import json
import time
import hashlib
from typing import Any, Callable, Dict, List, Optional, Tuple, Type
from pydantic import BaseModel, ValidationError
from backend.app.core.config import settings

# Approximate per-1M token pricing (USD) for Gemini Flash / Pro
MODEL_PRICING_PER_1M = {
    "gemini-3.8-flash": {"in": 0.15, "out": 0.60},
    "gemini-3.1-pro": {"in": 1.25, "out": 5.00},
    "gemini-2.5-flash": {"in": 0.15, "out": 0.60},
    "gemini-2.5-pro": {"in": 1.25, "out": 5.00},
}

def estimate_cost_usd(model: str, tokens_in: int, tokens_out: int) -> float:
    pricing = MODEL_PRICING_PER_1M.get(model, {"in": 0.15, "out": 0.60})
    return round((tokens_in * pricing["in"] + tokens_out * pricing["out"]) / 1_000_000.0, 6)

class InvestigationBudget:
    """Enforces per-investigation step, token, and USD cost budgets."""
    def __init__(
        self,
        max_steps: int = None,
        max_tokens: int = None,
        max_cost_usd: float = None,
    ):
        self.max_steps = max_steps or settings.AGENT_MAX_STEPS
        self.max_tokens = max_tokens or settings.AGENT_MAX_TOKENS
        self.max_cost_usd = max_cost_usd or settings.AGENT_MAX_COST_USD
        self.steps_used = 0
        self.tokens_in = 0
        self.tokens_out = 0
        self.cost_usd = 0.0

    @property
    def total_tokens(self) -> int:
        return self.tokens_in + self.tokens_out

    def record_usage(self, model: str, t_in: int, t_out: int):
        self.tokens_in += max(0, int(t_in))
        self.tokens_out += max(0, int(t_out))
        self.cost_usd = round(self.cost_usd + estimate_cost_usd(model, t_in, t_out), 6)

    def can_continue(self) -> Tuple[bool, Optional[str]]:
        if self.steps_used >= self.max_steps:
            return False, f"Max steps budget ({self.max_steps}) reached"
        if self.total_tokens >= self.max_tokens:
            return False, f"Max token budget ({self.max_tokens}) reached"
        if self.cost_usd >= self.max_cost_usd:
            return False, f"Max cost budget (${self.max_cost_usd:.4f}) reached"
        return True, None

    def summary(self, model: str) -> Dict[str, Any]:
        return {
            "prompt_tokens": self.tokens_in,
            "completion_tokens": self.tokens_out,
            "total_tokens": self.total_tokens,
            "cost_usd": self.cost_usd,
            "steps_used": self.steps_used,
            "model": model,
        }

class ModelRouter:
    """
    Task-based model router with caching, structured output validation + retry,
    and graceful degradation to deterministic fallback when GEMINI_API_KEY is unset
    or budgets/API errors occur.
    """
    def __init__(self):
        self._client = None
        self._cache: Dict[str, Any] = {}
        if settings.GEMINI_API_KEY:
            try:
                from google import genai
                self._client = genai.Client(api_key=settings.GEMINI_API_KEY)
            except Exception:
                self._client = None

    @property
    def is_live_llm_available(self) -> bool:
        return self._client is not None and bool(settings.GEMINI_API_KEY)

    def select_model(self, task_type: str) -> str:
        fast_tasks = {"triage", "summary", "log_label", "assistant_fast"}
        if task_type in fast_tasks:
            return settings.GEMINI_FAST_MODEL
        return settings.GEMINI_STRONG_MODEL

    def _cache_key(self, model: str, prompt: str) -> str:
        return hashlib.sha256(f"{model}:{prompt}".encode("utf-8")).hexdigest()

    def generate_structured(
        self,
        task_type: str,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
        budget: InvestigationBudget,
        max_retries: int = 2,
    ) -> Tuple[Optional[BaseModel], Dict[str, Any]]:
        """
        Invoke Gemini with structured JSON output validated against `schema_cls`.
        Retries on schema violations. Returns (parsed_model_or_None, span_meta).
        """
        model = self.select_model(task_type)
        start = time.perf_counter()

        if not self.is_live_llm_available:
            return None, {
                "model_used": "deterministic-fallback",
                "tokens_in": 0,
                "tokens_out": 0,
                "cost_usd": 0.0,
                "latency_ms": int((time.perf_counter() - start) * 1000),
                "status": "FALLBACK_NO_API_KEY",
            }

        ok, reason = budget.can_continue()
        if not ok:
            return None, {
                "model_used": model,
                "tokens_in": 0,
                "tokens_out": 0,
                "cost_usd": 0.0,
                "latency_ms": 0,
                "status": f"BUDGET_EXCEEDED: {reason}",
            }

        ckey = self._cache_key(model, system_prompt + user_prompt + schema_cls.__name__)
        if ckey in self._cache:
            return self._cache[ckey], {
                "model_used": model,
                "tokens_in": 0,
                "tokens_out": 0,
                "cost_usd": 0.0,
                "latency_ms": 1,
                "status": "CACHE_HIT",
            }

        from google.genai import types
        last_err = None
        prompt_text = user_prompt

        for attempt in range(max_retries + 1):
            try:
                budget.steps_used += 1
                resp = self._client.models.generate_content(
                    model=model,
                    contents=prompt_text,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        response_mime_type="application/json",
                        response_schema=schema_cls,
                        temperature=0.1,
                    ),
                )
                usage = getattr(resp, "usage_metadata", None)
                t_in = getattr(usage, "prompt_token_count", 0) or 0
                t_out = getattr(usage, "candidates_token_count", 0) or 0
                budget.record_usage(model, t_in, t_out)

                parsed = schema_cls.model_validate_json(resp.text)
                self._cache[ckey] = parsed
                return parsed, {
                    "model_used": model,
                    "tokens_in": t_in,
                    "tokens_out": t_out,
                    "cost_usd": estimate_cost_usd(model, t_in, t_out),
                    "latency_ms": int((time.perf_counter() - start) * 1000),
                    "status": "OK",
                }
            except (ValidationError, json.JSONDecodeError) as ve:
                last_err = str(ve)
                prompt_text = (
                    f"{user_prompt}\n\nPrevious response failed schema validation: {last_err}. "
                    f"Return strictly valid JSON matching the schema."
                )
            except Exception as e:
                last_err = str(e)
                break

        return None, {
            "model_used": model,
            "tokens_in": 0,
            "tokens_out": 0,
            "cost_usd": 0.0,
            "latency_ms": int((time.perf_counter() - start) * 1000),
            "status": f"ERROR_FALLBACK: {last_err}",
        }

    def run_tool_loop(
        self,
        task_type: str,
        system_prompt: str,
        user_prompt: str,
        tool_callables: Dict[str, Callable[..., Dict[str, Any]]],
        budget: InvestigationBudget,
    ) -> Tuple[Optional[str], List[Dict[str, Any]], Dict[str, Any]]:
        """
        Execute a bounded Gemini function-calling loop where the model selects tools.
        Returns (final_text_or_None, tool_trace, span_meta).
        """
        model = self.select_model(task_type)
        start = time.perf_counter()
        trace: List[Dict[str, Any]] = []

        if not self.is_live_llm_available:
            return None, trace, {
                "model_used": "deterministic-fallback",
                "tokens_in": 0,
                "tokens_out": 0,
                "cost_usd": 0.0,
                "latency_ms": 0,
                "status": "FALLBACK_NO_API_KEY",
            }

        from google.genai import types
        # Build function declarations from tool_callables
        tools_list = list(tool_callables.values())
        contents: List[Any] = [user_prompt]
        total_in = 0
        total_out = 0

        try:
            while True:
                ok, reason = budget.can_continue()
                if not ok:
                    return None, trace, {
                        "model_used": model,
                        "tokens_in": total_in,
                        "tokens_out": total_out,
                        "cost_usd": estimate_cost_usd(model, total_in, total_out),
                        "latency_ms": int((time.perf_counter() - start) * 1000),
                        "status": f"BUDGET_STOP: {reason}",
                    }

                budget.steps_used += 1
                resp = self._client.models.generate_content(
                    model=model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        tools=tools_list,
                        temperature=0.1,
                    ),
                )
                usage = getattr(resp, "usage_metadata", None)
                t_in = getattr(usage, "prompt_token_count", 0) or 0
                t_out = getattr(usage, "candidates_token_count", 0) or 0
                total_in += t_in
                total_out += t_out
                budget.record_usage(model, t_in, t_out)

                fn_calls = getattr(resp, "function_calls", None) or []
                if not fn_calls:
                    return resp.text, trace, {
                        "model_used": model,
                        "tokens_in": total_in,
                        "tokens_out": total_out,
                        "cost_usd": estimate_cost_usd(model, total_in, total_out),
                        "latency_ms": int((time.perf_counter() - start) * 1000),
                        "status": "OK",
                    }

                # Append model turn and execute requested tools
                if resp.candidates:
                    contents.append(resp.candidates[0].content)

                tool_parts = []
                for fc in fn_calls:
                    fn_name = fc.name
                    fn_args = dict(fc.args or {})
                    fn = tool_callables.get(fn_name)
                    if fn is None:
                        result = {"error": f"Unknown or unauthorized tool: {fn_name}"}
                    else:
                        try:
                            result = fn(**fn_args)
                        except Exception as te:
                            result = {"error": f"Tool execution error: {te}"}
                    trace.append({"tool": fn_name, "args": fn_args, "evidence_id": result.get("evidence_id")})
                    tool_parts.append(
                        types.Part.from_function_response(name=fn_name, response=result)
                    )
                contents.append(types.Content(role="user", parts=tool_parts))
        except Exception as e:
            return None, trace, {
                "model_used": model,
                "tokens_in": total_in,
                "tokens_out": total_out,
                "cost_usd": estimate_cost_usd(model, total_in, total_out),
                "latency_ms": int((time.perf_counter() - start) * 1000),
                "status": f"ERROR_FALLBACK: {e}",
            }

model_router = ModelRouter()
