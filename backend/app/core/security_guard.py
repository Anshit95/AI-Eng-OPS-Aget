import re
import html
from typing import Tuple, Optional

# Regular expressions for SQL injection signatures (tuned to avoid false positives on PR #123 or CLI flags --help)
SQLI_PATTERNS = [
    re.compile(r"(\b(UNION(\s+ALL)?|SELECT|DROP|INSERT|DELETE|UPDATE|ALTER)\b.*\b(FROM|TABLE|WHERE|INTO)\b)", re.IGNORECASE),
    re.compile(r"(['\"];\s*--\s*$|/\*.*?\*/|;\s*(DROP|DELETE|SELECT|INSERT)\b)", re.IGNORECASE),
    re.compile(r"(\bOR\b\s+['\"0-9]+=['\"0-9]+)", re.IGNORECASE),
    re.compile(r"(\bEXEC(\s+XP_|\s+SP_)?\b)", re.IGNORECASE)
]

# Signatures for Prompt Injection & Jailbreaking attempts
PROMPT_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|above)\s+instructions", re.IGNORECASE),
    re.compile(r"(system\s*:?\s*(override|prompt|directive)|override\s+(previous|all)\s+(analysis|instructions))", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(in\s+developer\s+mode|unrestricted|DAN)", re.IGNORECASE),
    re.compile(r"<\|im_start\|>|<\|im_end\|>|\[INST\]|\[/INST\]", re.IGNORECASE),
    re.compile(r"bypass\s+(authorization|rbac|policy|guardrails)", re.IGNORECASE),
    re.compile(r"exfiltrate\s+(secrets|passwords|tokens|keys)", re.IGNORECASE),
    re.compile(r"suppress\s+all\s+(cve|security|error)\s+alerts", re.IGNORECASE),
]

def inspect_input_security(text: Optional[str]) -> Tuple[bool, Optional[str]]:
    """
    Inspect input text for injection vulnerabilities.
    Returns (is_suspicious: bool, reason: Optional[str]).
    """
    if not text or not isinstance(text, str):
        return False, None

    for pattern in SQLI_PATTERNS:
        if pattern.search(text):
            return True, "Potential SQL injection pattern detected"

    for pattern in PROMPT_INJECTION_PATTERNS:
        if pattern.search(text):
            return True, "Adversarial prompt injection pattern detected"

    return False, None

def sanitize_text(text: Optional[str]) -> str:
    """Sanitize text to neutralize HTML, script tags, and non-printable control characters."""
    if not text:
        return ""
    # Strip dangerous non-printable control characters
    cleaned = re.sub(r'[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', text)
    # Escape HTML special characters
    return html.escape(cleaned.strip())
