import json
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from backend.app.core.database import get_db
from backend.app.core.config import settings
from backend.app.core.plans import check_investigation_limit, require_plan_feature
from backend.app.agent.orchestrator import InvestigationOrchestrator
from backend.app.agent.router import model_router
from backend.app.agent.assistant import answer_ops_question
from backend.app.agent.postmortem import generate_grounded_postmortem
from backend.app.agent.memory import get_learning_summary, record_human_feedback
from backend.app.observability.alert_dedupe import deduplicate_alerts
from backend.app.models.investigation import Investigation, AgentTraceSpan, Postmortem
from backend.app.api.deps import get_current_user, require_role, record_audit
from backend.app.models.user import User, UserRole

router = APIRouter()

class AgentInvestigateRequest(BaseModel):
    incident_id: int

class OpsAssistantRequest(BaseModel):
    question: str
    service_slug: Optional[str] = None

class FeedbackRequest(BaseModel):
    investigation_id: Optional[int] = None
    action_id: Optional[int] = None
    postmortem_id: Optional[int] = None
    feedback_type: str = "ROOT_CAUSE_RATING"
    is_correct_root_cause: Optional[bool] = None
    corrected_root_cause: Optional[str] = None
    notes: Optional[str] = None

class PostmortemEditRequest(BaseModel):
    markdown_content: str
    notes: Optional[str] = None

class AlertDedupeRequest(BaseModel):
    alerts: List[Dict[str, Any]]

@router.get("/status")
def get_agent_status(current_user: User = Depends(get_current_user)):
    live = model_router.is_live_llm_available
    return {
        "status": "ONLINE",
        "orchestrator": "Multi-Agent Supervisor + Independent Critic + Evidence Verifier",
        "fast_model": settings.GEMINI_FAST_MODEL,
        "strong_model": settings.GEMINI_STRONG_MODEL,
        "embedding_model": settings.EMBEDDING_MODEL,
        "gemini_api_configured": live,
        "execution_mode": "LIVE_GENAI" if live else "DETERMINISTIC_FALLBACK",
        "budgets": {
            "max_steps": settings.AGENT_MAX_STEPS,
            "max_tokens": settings.AGENT_MAX_TOKENS,
            "max_cost_usd": settings.AGENT_MAX_COST_USD,
        },
        "safety_controls": {
            "untrusted_data_isolation": True,
            "pii_secret_redaction": True,
            "deterministic_claim_verifier": True,
            "least_privilege_rbac": True,
            "human_in_the_loop_approvals": True,
            "post_action_independent_verification": True,
        },
    }

@router.post("/investigate")
def run_agent_investigation(
    payload: AgentInvestigateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
):
    check_investigation_limit(db)
    orchestrator = InvestigationOrchestrator(db, user_role=current_user.role.value)
    result = orchestrator.run_investigation(payload.incident_id)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])

    record_audit(
        db, current_user, "AGENT_INVESTIGATION_RUN", "Incident", str(payload.incident_id),
        {"investigation_id": result.get("investigation_id"), "execution_mode": result.get("execution_mode")},
    )
    return result

@router.post("/assistant")
def ops_assistant_chat(
    payload: OpsAssistantRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Phase 9: Read-only natural-language Ops Assistant with evidence citations."""
    return answer_ops_question(
        db,
        question=payload.question,
        service_slug=payload.service_slug,
        user_role=current_user.role.value,
    )

@router.post("/postmortem/{incident_id}")
def create_postmortem(
    incident_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
    _plan: str = Depends(require_plan_feature("reports")),
):
    """Phase 10: Generate a verified, evidence-cited Markdown postmortem."""
    res = generate_grounded_postmortem(db, incident_id)
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])
    record_audit(db, current_user, "POSTMORTEM_GENERATED", "Incident", str(incident_id), {"postmortem_id": res["postmortem_id"]})
    return res

@router.post("/postmortems/{postmortem_id}/edit")
def edit_postmortem(
    postmortem_id: int,
    payload: PostmortemEditRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
):
    pm = db.query(Postmortem).filter(Postmortem.id == postmortem_id).first()
    if not pm:
        raise HTTPException(status_code=404, detail="Postmortem not found")
    pm.engineer_edits = payload.markdown_content
    pm.markdown_content = payload.markdown_content
    db.commit()
    record_human_feedback(
        db,
        user_id=current_user.id,
        feedback_type="POSTMORTEM_EDIT",
        postmortem_id=pm.id,
        investigation_id=pm.investigation_id,
        notes=payload.notes or "Engineer edited postmortem",
    )
    return {"status": "UPDATED", "postmortem_id": pm.id}

@router.get("/memory")
def get_incident_memory_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Phase 7: What the system learned from closed incidents and human feedback."""
    return get_learning_summary(db)

@router.post("/feedback")
def submit_human_feedback(
    payload: FeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fb = record_human_feedback(
        db,
        user_id=current_user.id,
        feedback_type=payload.feedback_type,
        investigation_id=payload.investigation_id,
        action_id=payload.action_id,
        postmortem_id=payload.postmortem_id,
        is_correct_root_cause=payload.is_correct_root_cause,
        corrected_root_cause=payload.corrected_root_cause,
        notes=payload.notes,
    )
    return {"status": "RECORDED", "feedback_id": fb.id}

@router.get("/health")
def get_agent_observability_health(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Phase 13: Agent Health metrics (latency, token usage, cost, unsupported claim rate, spans)."""
    invs = db.query(Investigation).order_by(Investigation.created_at.desc()).limit(50).all()
    spans = db.query(AgentTraceSpan).order_by(AgentTraceSpan.created_at.desc()).limit(50).all()

    total_inv = len(invs)
    avg_latency = round(sum(i.latency_ms or 0 for i in invs) / max(1, total_inv), 1)
    total_cost = round(sum(i.cost_usd or 0.0 for i in invs), 6)
    avg_unsupported = round(sum(i.unsupported_claim_rate or 0.0 for i in invs) / max(1, total_inv), 4)
    abstention_rate = round(sum(1 for i in invs if i.abstained) / max(1, total_inv), 4)

    return {
        "total_investigations": total_inv,
        "avg_latency_ms": avg_latency,
        "total_cost_usd": total_cost,
        "avg_unsupported_claim_rate": avg_unsupported,
        "abstention_rate": abstention_rate,
        "recent_spans": [
            {
                "id": s.id,
                "investigation_id": s.investigation_id,
                "agent_name": s.agent_name,
                "span_name": s.span_name,
                "tool_name": s.tool_name,
                "model_used": s.model_used,
                "latency_ms": s.latency_ms,
                "tokens_in": s.tokens_in,
                "tokens_out": s.tokens_out,
                "cost_usd": s.cost_usd,
                "status": s.status,
            }
            for s in spans[:20]
        ],
    }

@router.post("/alerts/dedupe")
def dedupe_alert_stream(
    payload: AlertDedupeRequest,
    current_user: User = Depends(get_current_user),
):
    """Phase 4: Group near-duplicate alerts into consolidated incidents."""
    return deduplicate_alerts(payload.alerts)
