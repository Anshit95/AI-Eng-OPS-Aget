import re
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session

from backend.app.agent.tools import AgentTools
from backend.app.agent.router import model_router, InvestigationBudget
from backend.app.agent.verifier import EvidenceStore
from backend.app.models.service import Service

def answer_ops_question(
    db: Session,
    question: str,
    service_slug: Optional[str] = None,
    user_role: str = "Engineer",
) -> Dict[str, Any]:
    """
    Phase 9: Natural-language Ops Assistant using typed read-only tools.
    Refuses/escalates when evidence is missing; never executes actions directly.
    """
    q_lower = question.lower().strip()
    store = EvidenceStore()
    tools = AgentTools(db, user_role=user_role, evidence_store=store)

    # Infer service_slug if not provided
    if not service_slug:
        services = db.query(Service).all()
        for s in services:
            if s.slug in q_lower or s.name.lower() in q_lower:
                service_slug = s.slug
                break

    # If user asks to mutate/execute directly, remind them of approval workflow
    if re.search(r"\b(execute\s+(rollback|restart|hotfix|rotation)|rollback\s+.*\bnow\b|restart\s+.*\bnow\b|delete\s+|drop\s+table)\b", q_lower):
        return {
            "answer": "Direct action execution via chat is disabled by policy. Please propose an action through the Controlled Remediation Approval Queue so an Administrator can review and verify it.",
            "abstained": True,
            "citations": [],
            "execution_mode": "POLICY_GUARD",
        }

    if not service_slug and not any(kw in q_lower for kw in ["happened before", "past incident", "runbook", "cve", "iam"]):
        return {
            "answer": "Insufficient context: please specify which microservice (e.g., payments-service, auth-service, order-processing) you are asking about so I can query its telemetry and deployments.",
            "abstained": True,
            "citations": [],
            "execution_mode": "DETERMINISTIC_FALLBACK",
        }

    # Gather read-only evidence relevant to the question
    gathered: List[Dict[str, Any]] = []
    if service_slug:
        if any(w in q_lower for w in ["slow", "latency", "error", "health", "metric", "why", "status", "happening"]):
            gathered.append(tools.query_service_metrics(service_slug, limit=15))
            gathered.append(tools.analyze_causality_and_changepoints(service_slug))
            gathered.append(tools.query_log_clusters(service_slug, limit=60))
        if any(w in q_lower for w in ["change", "deploy", "pr", "commit", "release", "recent", "why", "slow"]):
            gathered.append(tools.get_recent_deployments(service_slug))
        if any(w in q_lower for w in ["security", "cve", "iam", "vuln", "breach"]):
            gathered.append(tools.check_security_context(service_slug))

    if any(w in q_lower for w in ["happened before", "past", "similar", "history", "before"]):
        gathered.append(tools.recall_past_incidents(question, service_slug=service_slug))

    if any(w in q_lower for w in ["runbook", "procedure", "how to", "fix", "rollback"]):
        gathered.append(tools.search_runbooks_and_postmortems(question))

    items = store.all_items()
    if not items:
        return {
            "answer": "Insufficient evidence found in operational telemetry or runbooks to answer this question reliably. Escalating to human engineer.",
            "abstained": True,
            "citations": [],
            "execution_mode": "DETERMINISTIC_FALLBACK",
        }

    # Live Gemini synthesis if available
    if model_router.is_live_llm_available:
        budget = InvestigationBudget(max_steps=3, max_tokens=8000)
        ev_text = "\n".join(f"[{it.evidence_id}] {it.reference}: {it.finding}" for it in items)
        prompt = (
            f"Question: {question}\n\nVerified Tool Evidence:\n{ev_text}\n\n"
            f"Answer concisely, citing [evidence_id] for every factual claim. "
            f"If evidence is missing, say 'Insufficient evidence'."
        )
        text, _, meta = model_router.run_tool_loop(
            "assistant_fast",
            "You are a read-only SRE Ops Assistant. Cite [evidence_id] for every claim.",
            prompt,
            {},
            budget,
        )
        if text:
            return {
                "answer": text,
                "abstained": False,
                "citations": [{"evidence_id": it.evidence_id, "reference": it.reference, "finding": it.finding} for it in items],
                "execution_mode": "LIVE_GENAI",
                "token_usage": {"tokens_in": meta["tokens_in"], "tokens_out": meta["tokens_out"], "cost_usd": meta["cost_usd"]},
            }

    # Deterministic grounded summary
    lines = []
    for it in items:
        lines.append(f"- [{it.evidence_id}] **{it.reference}**: {it.finding}")
    answer = (
        f"Grounded summary for `{service_slug or 'cluster'}` based on {len(items)} read-only tool check(s):\n"
        + "\n".join(lines)
    )
    return {
        "answer": answer,
        "abstained": False,
        "citations": [{"evidence_id": it.evidence_id, "reference": it.reference, "finding": it.finding} for it in items],
        "execution_mode": "DETERMINISTIC_FALLBACK",
        "token_usage": {"tokens_in": 0, "tokens_out": 0, "cost_usd": 0.0},
    }
