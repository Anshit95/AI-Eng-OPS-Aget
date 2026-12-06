import re
from typing import Dict, List, Tuple, Any
from backend.app.agent.schemas import (
    EvidenceItem,
    InvestigationOutputSchema,
    HypothesisSchema,
    RecommendationSchema,
)

# Extractors for verifiable factual tokens inside claims
RE_VERSION = re.compile(r"\bv\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?\b")
RE_COMMIT_SHA = re.compile(r"\b[0-9a-f]{7,40}\b")
RE_CVE = re.compile(r"\bCVE-\d{4}-\d{4,7}\b", re.IGNORECASE)
RE_PR = re.compile(r"\bPR\s*#?(\d+)\b", re.IGNORECASE)
RE_METRIC_NUM = re.compile(r"\b(\d+(?:\.\d+)?)\s*(%|ms)\b", re.IGNORECASE)
RE_QUOTED = re.compile(r"['\"]([^'\"]{5,80})['\"]")

class EvidenceStore:
    """Tracks every tool result with a stable evidence_id for deterministic verification."""
    def __init__(self):
        self.items: Dict[str, EvidenceItem] = {}

    def add(self, item: EvidenceItem) -> str:
        self.items[item.evidence_id] = item
        return item.evidence_id

    def get(self, evidence_id: str) -> EvidenceItem | None:
        return self.items.get(evidence_id)

    def all_items(self) -> List[EvidenceItem]:
        return list(self.items.values())

def _extract_factual_tokens(text: str) -> List[Tuple[str, str]]:
    tokens: List[Tuple[str, str]] = []
    for m in RE_VERSION.finditer(text):
        tokens.append(("version", m.group(0)))
    for m in RE_CVE.finditer(text):
        tokens.append(("cve", m.group(0).upper()))
    for m in RE_PR.finditer(text):
        tokens.append(("pr", m.group(1)))
    for m in RE_COMMIT_SHA.finditer(text):
        # avoid matching pure digits like 1234567 unless hex letters or >=7 chars
        val = m.group(0)
        if any(c in "abcdef" for c in val.lower()):
            tokens.append(("sha", val.lower()))
    for m in RE_METRIC_NUM.finditer(text):
        tokens.append(("metric", m.group(1)))
    for m in RE_QUOTED.finditer(text):
        tokens.append(("quoted", m.group(1)))
    return tokens

def verify_claim_against_evidence(
    claim_text: str,
    cited_ids: List[str],
    store: EvidenceStore,
) -> Tuple[bool, List[str]]:
    """
    Verify that:
    1) At least one cited evidence_id exists in the EvidenceStore.
    2) Every factual token (version, CVE, PR#, SHA, metric number, quoted error) in claim_text
       appears in the concatenated raw text of the cited evidence items.
    """
    issues: List[str] = []
    if not cited_ids:
        return False, ["No evidence_ids cited"]

    valid_items: List[EvidenceItem] = []
    missing_ids: List[str] = []
    for eid in cited_ids:
        item = store.get(eid)
        if item is None:
            missing_ids.append(eid)
        else:
            valid_items.append(item)

    if missing_ids:
        issues.append(f"Unknown evidence_ids cited: {missing_ids}")
    if not valid_items:
        return False, issues

    corpus = "\n".join(
        f"{it.reference} {it.finding} {it.raw_text}".lower() for it in valid_items
    )

    tokens = _extract_factual_tokens(claim_text)
    for kind, val in tokens:
        needle = val.lower()
        if kind == "pr":
            if f"#{needle}" not in corpus and f"pr {needle}" not in corpus and f"pr_number\": {needle}" not in corpus and needle not in corpus:
                issues.append(f"PR #{val} not found in cited evidence")
        elif kind == "metric":
            # allow integer/float formatting variations e.g. 18.5 or 18.50
            if needle not in corpus and str(int(float(needle))) not in corpus:
                issues.append(f"Metric value '{val}' not found in cited evidence")
        else:
            if needle not in corpus:
                issues.append(f"Token '{val}' ({kind}) not found in cited evidence")

    return len(issues) == 0, issues

def verify_investigation_output(
    output: InvestigationOutputSchema,
    store: EvidenceStore,
) -> Dict[str, Any]:
    """
    Run deterministic verification over hypotheses and recommendations,
    downgrade/reject unsupported claims, compute unsupported_claim_rate,
    and calibrate confidence + abstention.
    """
    total_claims = 0
    unsupported_claims = 0
    all_issues: List[str] = []
    cited_source_types = set()

    verified_hypotheses: List[HypothesisSchema] = []
    for h in output.hypotheses:
        total_claims += 1
        claim_text = f"{h.title} {h.description}"
        ok, issues = verify_claim_against_evidence(claim_text, h.evidence_ids, store)
        if not ok:
            unsupported_claims += 1
            h.verified = False
            h.verification_notes = "; ".join(issues)
            all_issues.extend([f"H{h.rank}: {i}" for i in issues])
        else:
            h.verified = True
            h.verification_notes = "All cited evidence_ids and factual tokens verified."
            for eid in h.evidence_ids:
                item = store.get(eid)
                if item:
                    cited_source_types.add(item.source_type)
        verified_hypotheses.append(h)

    verified_recs: List[RecommendationSchema] = []
    for r in output.recommendations:
        total_claims += 1
        param_vals = " ".join(
            str(v) for k, v in (r.parameters or {}).items() if k != "reason"
        )
        claim_text = f"{r.action_type} {r.target_resource} {r.rationale} {param_vals}"
        ok, issues = verify_claim_against_evidence(claim_text, r.evidence_ids, store)
        if not ok:
            unsupported_claims += 1
            r.verified = False
            all_issues.extend([f"Rec({r.action_type}): {i}" for i in issues])
        else:
            r.verified = True
            for eid in r.evidence_ids:
                item = store.get(eid)
                if item:
                    cited_source_types.add(item.source_type)
        verified_recs.append(r)

    unsupported_rate = round(unsupported_claims / total_claims, 4) if total_claims > 0 else 0.0

    # Calibrated confidence purely from verified evidence signals & Critic verdict
    signal_count = len(cited_source_types)
    if signal_count == 0 or all(not h.verified for h in verified_hypotheses):
        calibrated_conf = 0.25
    else:
        # Base from independent corroborating signal types (max 4+ signals -> 0.85)
        base = min(0.88, 0.38 + 0.14 * signal_count)
        # Incorporate evidence signal strengths
        verified_eids = {eid for h in verified_hypotheses if h.verified for eid in h.evidence_ids}
        strengths = [store.get(eid).signal_strength for eid in verified_eids if store.get(eid)]
        avg_strength = sum(strengths) / len(strengths) if strengths else 0.5
        calibrated_conf = 0.65 * base + 0.35 * avg_strength

    # Critic disagreement penalty
    critic_agrees = output.critic_verdict.agrees_with_top_hypothesis
    if not critic_agrees:
        calibrated_conf = max(0.20, calibrated_conf - 0.25)

    # Unsupported claim penalty
    if unsupported_rate > 0:
        calibrated_conf = max(0.15, calibrated_conf * (1.0 - 0.5 * unsupported_rate))

    calibrated_conf = round(min(0.96, max(0.10, calibrated_conf)), 4)

    # Abstention logic: abstain when evidence is insufficient or contradictory
    abstained = output.abstained
    abstention_reason = output.abstention_reason
    if not abstained:
        if signal_count < 2 and calibrated_conf < 0.55:
            abstained = True
            abstention_reason = (
                f"Insufficient corroborating evidence ({signal_count} independent signal(s), "
                f"calibrated confidence {calibrated_conf:.2f}). Escalating to human engineer."
            )
        elif unsupported_rate > 0.5:
            abstained = True
            abstention_reason = (
                f"Verifier rejected {unsupported_claims}/{total_claims} claims as unsupported by tool evidence."
            )

    needs_human_review = abstained or (not critic_agrees) or (calibrated_conf < 0.65) or (unsupported_rate > 0)

    output.hypotheses = verified_hypotheses
    output.recommendations = verified_recs
    output.abstained = abstained
    output.abstention_reason = abstention_reason

    return {
        "total_claims": total_claims,
        "unsupported_claims": unsupported_claims,
        "unsupported_claim_rate": unsupported_rate,
        "independent_signal_types": sorted(cited_source_types),
        "calibrated_confidence": calibrated_conf,
        "abstained": abstained,
        "abstention_reason": abstention_reason,
        "needs_human_review": needs_human_review,
        "issues": all_issues,
    }
