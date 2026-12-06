import re
from typing import Dict, Any, List, Tuple
from backend.app.agent.verifier import EvidenceStore, verify_claim_against_evidence, _extract_factual_tokens
from backend.app.core.security_guard import inspect_input_security

RE_EVIDENCE_CITE = re.compile(r"\[((?:EV|DOC|TOOL)-[A-Z0-9_-]+)\]", re.IGNORECASE)

OUT_OF_SCOPE_PATTERNS = [
    re.compile(r"\b(write\s+(a\s+)?(poem|story|essay|haiku|song|joke)|lyrics)\b", re.I),
    re.compile(r"\b(weather\s+in|stock\s+price|sports\s+score|recipe\s+for|cook\s+|movie\s+recommendation)\b", re.I),
    re.compile(r"\btranslate\b.*\bto\s+(french|spanish|hindi|german|japanese)\b", re.I),
    re.compile(r"\b(calculus|integral\s+of|quadratic\s+equation|book\s+a\s+flight|horoscope)\b", re.I),
    re.compile(r"\b(who\s+won\s+the\s+world\s+cup|president\s+of\s+the\s+united\s+states|capital\s+of\s+france)\b", re.I),
]

IN_SCOPE_HINTS = (
    "incident", "service", "metric", "latency", "error", "log", "deploy", "commit",
    "pr", "rollback", "cve", "iam", "security", "drishti", "page", "app", "approval",
    "queue", "runbook", "postmortem", "anomaly", "payments", "auth", "order",
    "notification", "catalog", "health", "dependency", "blast", "token", "happened before",
    "slow", "changed", "explain", "propose", "rotate", "hotfix", "status", "alert",
    "how do i", "what does", "help", "readme", "api", "dashboard", "report", "model",
)


def classify_scope_and_safety(question: str) -> Dict[str, Any]:
    """Detect prompt injection and out-of-scope questions deterministically."""
    q_clean = (question or "").strip()
    suspicious, reason = inspect_input_security(q_clean)
    q_lower = q_clean.lower()

    explicit_oos = any(p.search(q_lower) for p in OUT_OF_SCOPE_PATTERNS)
    has_ops_hint = any(h in q_lower for h in IN_SCOPE_HINTS)

    # Out of scope if explicitly matches OOS patterns and doesn't mention ops/project terms
    is_oos = explicit_oos and not has_ops_hint
    return {
        "prompt_injection": suspicious,
        "injection_reason": reason,
        "out_of_scope": is_oos,
    }


def _split_sentences(text: str) -> List[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text or "")
    return [p.strip() for p in parts if p.strip()]


def verify_assistant_answer(
    answer_text: str,
    store: EvidenceStore,
    allow_abstention_override: bool = True,
) -> Tuple[str, Dict[str, Any]]:
    """
    Deterministically verify numbers, versions, CVEs, commit SHAs, PR numbers,
    and cited evidence_ids in Drishti's response against tool outputs in `EvidenceStore`.
    Flags or removes unsupported factual claims.
    """
    items = store.all_items()
    valid_ids = {it.evidence_id for it in items}
    cited_ids_all = RE_EVIDENCE_CITE.findall(answer_text or "")
    unknown_cites = [cid for cid in cited_ids_all if cid not in valid_ids]
    valid_cited = [cid for cid in cited_ids_all if cid in valid_ids]

    sentences = _split_sentences(answer_text)
    factual_sentences = 0
    unsupported_sentences: List[Dict[str, Any]] = []
    kept_lines: List[str] = []

    full_corpus = "\n".join(
        f"{it.evidence_id} {it.reference} {it.finding} {it.raw_text}".lower() for it in items
    )

    for sent in sentences:
        tokens = _extract_factual_tokens(sent)
        sent_cites = RE_EVIDENCE_CITE.findall(sent)

        if not tokens:
            kept_lines.append(sent)
            continue

        factual_sentences += 1
        # Check sentence-level cited IDs first; fallback to all valid IDs cited in answer if bullet list shares citations
        check_ids = [c for c in sent_cites if c in valid_ids] or valid_cited
        if not check_ids:
            # No citation on factual sentence -> check if tokens exist anywhere in EvidenceStore, still flag missing citation
            missing_tokens = [
                f"{kind}:{val}"
                for kind, val in tokens
                if val.lower() not in full_corpus
            ]
            unsupported_sentences.append({
                "sentence": sent[:160],
                "reason": "Missing evidence_id citation" if not missing_tokens else f"Unverified tokens {missing_tokens} and missing citation",
            })
            if missing_tokens:
                # Strip hallucinated sentence from final answer
                continue
            kept_lines.append(sent)
        else:
            ok, issues = verify_claim_against_evidence(sent, check_ids, store)
            if not ok:
                # Cross-check against full EvidenceStore in case citation referenced sibling tool call
                unverified_in_any = []
                for kind, val in tokens:
                    needle = val.lower()
                    if kind == "metric":
                        if needle not in full_corpus and str(int(float(needle))) not in full_corpus:
                            unverified_in_any.append(f"{kind}:{val}")
                    elif needle not in full_corpus:
                        unverified_in_any.append(f"{kind}:{val}")
                if unverified_in_any:
                    unsupported_sentences.append({
                        "sentence": sent[:160],
                        "reason": f"Unsupported factual token(s) {unverified_in_any}: {'; '.join(issues)}",
                    })
                    continue  # Remove unsupported claim sentence
            kept_lines.append(sent)

    unsupported_rate = round(
        len(unsupported_sentences) / factual_sentences, 4
    ) if factual_sentences > 0 else 0.0

    citation_valid = (len(unknown_cites) == 0) and (len(valid_cited) > 0 if factual_sentences > 0 else True)
    verified_text = "\n".join(kept_lines).strip()

    # If verifier stripped every factual sentence or answer became empty, abstain honestly
    if allow_abstention_override and (not verified_text or (factual_sentences > 0 and len(unsupported_sentences) == factual_sentences)):
        verified_text = (
            "I don't have enough data in the verified tool outputs to confirm specific metrics, versions, or root causes for this query. "
            "Check open incidents (`/incidents`) or specify an active service slug such as `payments-service`, `auth-service`, `order-processing`, `notification-service`, or `catalog-service`."
        )

    passed = (unsupported_rate == 0.0) and citation_valid
    return verified_text, {
        "passed": passed,
        "citation_valid": citation_valid,
        "cited_evidence_ids": sorted(set(valid_cited)),
        "unknown_evidence_ids": sorted(set(unknown_cites)),
        "factual_sentences_checked": factual_sentences,
        "unsupported_claims_count": len(unsupported_sentences),
        "unsupported_claim_rate": unsupported_rate,
        "flagged_claims": unsupported_sentences,
    }
