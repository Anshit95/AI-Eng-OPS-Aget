import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.models.investigation import Investigation
from backend.app.schemas.investigation import InvestigationResponse, InvestigationCreateRequest
from backend.app.api.deps import get_current_user, require_role, record_audit
from backend.app.models.user import User, UserRole
from backend.app.agent.orchestrator import InvestigationOrchestrator

router = APIRouter()

def _serialize_investigation(inv: Investigation) -> InvestigationResponse:
    return InvestigationResponse(
        id=inv.id,
        incident_id=inv.incident_id,
        incident_number=inv.incident.incident_number if inv.incident else None,
        service_name=inv.incident.service.name if inv.incident and inv.incident.service else None,
        status=inv.status.value,
        summary=inv.summary,
        root_cause_hypotheses=json.loads(inv.root_cause_hypotheses_json or "[]"),
        evidence_citations=json.loads(inv.evidence_citations_json or "[]"),
        recommendations=json.loads(inv.recommendations_json or "[]"),
        confidence_score=inv.confidence_score,
        token_usage=json.loads(inv.token_usage_json or "{}"),
        execution_mode=getattr(inv, "execution_mode", "DETERMINISTIC_FALLBACK") or "DETERMINISTIC_FALLBACK",
        abstained=bool(getattr(inv, "abstained", False)),
        abstention_reason=getattr(inv, "abstention_reason", None),
        impact_statement=getattr(inv, "impact_statement", None),
        critic_verdict=json.loads(inv.critic_verdict_json) if getattr(inv, "critic_verdict_json", None) else None,
        agent_traces=json.loads(inv.agent_traces_json or "[]") if hasattr(inv, "agent_traces_json") else [],
        unsupported_claim_rate=float(getattr(inv, "unsupported_claim_rate", 0.0) or 0.0),
        needs_human_review=bool(getattr(inv, "needs_human_review", False)),
        redaction_summary=json.loads(inv.redaction_summary_json or "{}") if hasattr(inv, "redaction_summary_json") else {},
        cost_usd=float(getattr(inv, "cost_usd", 0.0) or 0.0),
        latency_ms=int(getattr(inv, "latency_ms", 0) or 0),
        created_at=inv.created_at,
        updated_at=inv.updated_at,
    )

@router.get("/", response_model=List[InvestigationResponse])
def list_investigations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    investigations = db.query(Investigation).order_by(Investigation.created_at.desc()).all()
    return [_serialize_investigation(inv) for inv in investigations]

@router.get("/{investigation_id}", response_model=InvestigationResponse)
def get_investigation(
    investigation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    inv = db.query(Investigation).filter(Investigation.id == investigation_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found")

    return _serialize_investigation(inv)

@router.post("/", response_model=InvestigationResponse)
def create_investigation(
    payload: InvestigationCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR]))
):
    orchestrator = InvestigationOrchestrator(db, user_role=current_user.role.value)
    result = orchestrator.run_investigation(payload.incident_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])

    record_audit(
        db, current_user, "INVESTIGATION_INITIATED", "Investigation", str(result["investigation_id"]),
        {"incident_id": payload.incident_id}
    )
    return get_investigation(result["investigation_id"], db, current_user)
