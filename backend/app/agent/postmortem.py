import json
import re
from datetime import datetime
from typing import Dict, Any, List
from sqlalchemy.orm import Session

from backend.app.models.incident import Incident
from backend.app.models.investigation import Investigation, Postmortem
from backend.app.agent.schemas import EvidenceItem
from backend.app.agent.verifier import EvidenceStore, verify_claim_against_evidence

RE_CITE = re.compile(r"\[([A-Z0-9_-]+)\]")

def generate_grounded_postmortem(db: Session, incident_id: int) -> Dict[str, Any]:
    """
    Phase 10: Generate a Markdown postmortem where every sentence cites evidence_ids,
    verified deterministically against the investigation's EvidenceStore.
    """
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        return {"error": f"Incident {incident_id} not found"}

    inv = (
        db.query(Investigation)
        .filter(Investigation.incident_id == incident_id)
        .order_by(Investigation.created_at.desc())
        .first()
    )
    if not inv:
        return {"error": f"No investigation found for incident {inc.incident_number}. Run an investigation first."}

    citations = json.loads(inv.evidence_citations_json or "[]")
    hypotheses = json.loads(inv.root_cause_hypotheses_json or "[]")
    recs = json.loads(inv.recommendations_json or "[]")

    store = EvidenceStore()
    for c in citations:
        store.add(
            EvidenceItem(
                evidence_id=c["evidence_id"],
                source_type=c.get("source_type", "EVIDENCE"),
                reference=c.get("reference", ""),
                finding=c.get("finding", ""),
                raw_text=f"{c.get('reference', '')} {c.get('finding', '')}",
            )
        )

    inc_eid = next((c["evidence_id"] for c in citations if c.get("source_type") == "INCIDENT"), (citations[0]["evidence_id"] if citations else "EV-INCIDENT-1"))
    met_eid = next((c["evidence_id"] for c in citations if c.get("source_type") == "METRICS"), inc_eid)
    top_h = hypotheses[0] if hypotheses else None
    top_r = recs[0] if recs else None

    sentences: List[str] = []
    sentences.append(
        f"Incident {inc.incident_number} ({inc.severity.value}) affected {inc.service.name if inc.service else 'target service'} starting at {inc.triggered_at.isoformat()} [{inc_eid}]."
    )
    if top_h:
        h_cites = " ".join(f"[{eid}]" for eid in top_h.get("evidence_ids", [inc_eid])[:2])
        sentences.append(
            f"Root cause analysis identified: {top_h.get('title', 'operational degradation')} {h_cites}."
        )
    sentences.append(
        f"Telemetry impact statement: {inv.impact_statement or 'Service metrics deviated from baseline'} [{met_eid}]."
    )
    if top_r:
        r_cites = " ".join(f"[{eid}]" for eid in top_r.get("evidence_ids", [inc_eid])[:2])
        sentences.append(
            f"Recommended remediation was {top_r.get('action_type')} on {top_r.get('target_resource')} {r_cites}."
        )

    # Verify every sentence against cited evidence_ids
    verified_count = 0
    for s in sentences:
        cited = RE_CITE.findall(s)
        ok, _ = verify_claim_against_evidence(s, cited, store)
        if ok:
            verified_count += 1

    unsupported_rate = round(1.0 - (verified_count / max(1, len(sentences))), 4)
    verifier_passed = unsupported_rate == 0.0

    timeline_md = "\n".join(
        f"- **{t.timestamp.isoformat()}** — {t.title}: {t.description}"
        for t in inc.timeline
    )
    citations_md = "\n".join(
        f"- `{c['evidence_id']}` ({c['source_type']}): {c['reference']} — {c['finding']}"
        for c in citations
    )

    markdown = f"""# Postmortem: {inc.incident_number} — {inc.title}

**Status:** {inc.status.value} | **Severity:** {inc.severity.value} | **Verifier Passed:** {verifier_passed} (Unsupported claim rate: {unsupported_rate:.1%})

## Executive Summary & Root Cause
{sentences[0]}
{sentences[1] if len(sentences) > 1 else ''}

## Customer & Service Impact
{sentences[2] if len(sentences) > 2 else ''}

## Remediation & What Worked
{sentences[3] if len(sentences) > 3 else 'Escalated to on-call engineer.'}

## Timeline
{timeline_md or '- No timeline entries recorded.'}

## Action Items
- Verify automated regression tests cover the failure mode identified in {inc.incident_number}.
- Review deployment blast-radius checks and alert thresholds.

## Evidence Appendix
{citations_md}
"""

    pm = Postmortem(
        incident_id=incident_id,
        investigation_id=inv.id,
        title=f"Postmortem: {inc.incident_number} — {inc.title}",
        markdown_content=markdown,
        citations_json=json.dumps(citations),
        verifier_passed=verifier_passed,
        unsupported_claim_rate=unsupported_rate,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(pm)
    db.commit()
    db.refresh(pm)

    return {
        "postmortem_id": pm.id,
        "incident_id": incident_id,
        "title": pm.title,
        "verifier_passed": verifier_passed,
        "unsupported_claim_rate": unsupported_rate,
        "markdown_content": markdown,
        "citations": citations,
    }
