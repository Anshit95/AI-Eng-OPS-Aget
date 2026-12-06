import re
from typing import Dict, Tuple, Any

REDACTION_RULES = [
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("jwt_token", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")),
    ("bearer_token", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9\-._~+/]+=*")),
    ("api_key_or_secret", re.compile(r"(?i)\b(password|passwd|secret|api_key|apikey|token|private_key)\s*[:=]\s*['\"]?([^\s'\",;]{6,})['\"]?")),
    ("ssn", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("credit_card", re.compile(r"\b(?:\d[ -]*?){13,16}\b")),
]

def redact_text(text: str) -> Tuple[str, Dict[str, int]]:
    """
    Redact secrets and PII from untrusted logs/PR text before sending to an LLM.
    Returns (redacted_text, counts_by_category).
    """
    if not text or not isinstance(text, str):
        return text or "", {}

    counts: Dict[str, int] = {}
    out = text
    for category, pattern in REDACTION_RULES:
        def _repl(match, cat=category):
            counts[cat] = counts.get(cat, 0) + 1
            if cat == "api_key_or_secret":
                return f"{match.group(1)}=[REDACTED:{cat.upper()}]"
            return f"[REDACTED:{cat.upper()}]"
        out = pattern.sub(_repl, out)
    return out, counts

def redact_structure(obj: Any) -> Tuple[Any, Dict[str, int]]:
    """Recursively redact strings inside dicts/lists and aggregate redaction counts."""
    total_counts: Dict[str, int] = {}

    def _merge(c: Dict[str, int]):
        for k, v in c.items():
            total_counts[k] = total_counts.get(k, 0) + v

    def _walk(node):
        if isinstance(node, str):
            cleaned, c = redact_text(node)
            _merge(c)
            return cleaned
        if isinstance(node, list):
            return [_walk(item) for item in node]
        if isinstance(node, dict):
            return {k: _walk(v) for k, v in node.items()}
        return node

    return _walk(obj), total_counts
