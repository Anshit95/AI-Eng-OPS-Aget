import json
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.rate_limit import SlidingWindowRateLimiter
from backend.app.agent.router import model_router
from backend.app.assistant.orchestrator import DrishtiCopilot, stream_drishti_sse
from backend.app.assistant.tools import DrishtiToolKit
from backend.app.models.assistant import AssistantConversation, AssistantMessage
from backend.app.models.investigation import HumanFeedback
from backend.app.models.user import User, UserRole
from backend.app.api.deps import get_current_user, require_role

router = APIRouter()
assistant_rate_limiter = SlidingWindowRateLimiter(requests_per_minute=45)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: Optional[int] = None
    context_service_slug: Optional[str] = None
    context_incident_id: Optional[int] = None
    stream: bool = True


class AssistantFeedbackRequest(BaseModel):
    message_id: int
    rating: int = Field(ge=-1, le=1)  # 1 or -1
    notes: Optional[str] = None


class ProposeActionRequest(BaseModel):
    action_type: str
    target_resource: str
    parameters: Dict[str, Any] = Field(default_factory=dict)
    rationale: str
    incident_id: Optional[int] = None


@router.get("/status")
def get_drishti_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Report true mode (LIVE_GENAI vs LIMITED_MODE), models, and accumulated user conversation token/cost metrics."""
    live = model_router.is_live_llm_available
    convs = db.query(AssistantConversation).filter(AssistantConversation.user_id == current_user.id).all()
    total_tokens = sum(c.total_tokens or 0 for c in convs)
    total_cost = round(sum(c.total_cost_usd or 0.0 for c in convs), 6)

    return {
        "name": "Drishti",
        "tagline": "Sees the incident, proves the cause",
        "custom_trained": False,
        "grounding_method": "Gemini function-calling (or deterministic tool lookups in Limited mode) grounded via typed read-only project tools + hybrid RAG + deterministic verifier",
        "execution_mode": "LIVE_GENAI" if live else "LIMITED_MODE",
        "gemini_api_configured": live,
        "fast_model": settings.GEMINI_FAST_MODEL if live else "deterministic-limited-mode (fast)",
        "strong_model": settings.GEMINI_STRONG_MODEL if live else "deterministic-limited-mode (strong)",
        "tools_count": 10,
        "user_conversations_count": len(convs),
        "user_total_tokens": total_tokens,
        "user_total_cost_usd": total_cost,
    }


@router.post("/chat")
def assistant_chat(
    request: Request,
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Conversational copilot endpoint for Drishti.
    Streams SSE (`event: meta | tool | token | verified | done`) by default (`stream=True`),
    or returns JSON directly if `stream=False`.
    """
    assistant_rate_limiter.check_rate_limit(request)
    copilot = DrishtiCopilot(db, user=current_user, user_role=current_user.role.value)

    if not payload.stream:
        return copilot.run_turn(
            question=payload.question,
            conversation_id=payload.conversation_id,
            context_service_slug=payload.context_service_slug,
            context_incident_id=payload.context_incident_id,
        )

    return StreamingResponse(
        stream_drishti_sse(
            copilot,
            question=payload.question,
            conversation_id=payload.conversation_id,
            context_service_slug=payload.context_service_slug,
            context_incident_id=payload.context_incident_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


def _serialize_message(m: AssistantMessage) -> Dict[str, Any]:
    return {
        "id": m.id,
        "role": m.role,
        "content": m.content,
        "execution_mode": m.execution_mode,
        "model_used": m.model_used,
        "tools_called": json.loads(m.tools_called_json or "[]"),
        "citations": json.loads(m.citations_json or "[]"),
        "verifier_result": json.loads(m.verifier_result_json) if m.verifier_result_json else None,
        "proposed_action": json.loads(m.proposed_action_json) if m.proposed_action_json else None,
        "abstained": m.abstained,
        "tokens_in": m.tokens_in,
        "tokens_out": m.tokens_out,
        "cost_usd": m.cost_usd,
        "latency_ms": m.latency_ms,
        "feedback": m.feedback,
        "created_at": m.created_at.isoformat(),
    }


@router.get("/conversations")
def list_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List persisted Drishti conversations belonging to the current user."""
    convs = (
        db.query(AssistantConversation)
        .filter(AssistantConversation.user_id == current_user.id)
        .order_by(AssistantConversation.updated_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": c.id,
            "title": c.title,
            "context_service_slug": c.context_service_slug,
            "context_incident_id": c.context_incident_id,
            "total_tokens": c.total_tokens,
            "total_cost_usd": c.total_cost_usd,
            "mode_last_used": c.mode_last_used,
            "message_count": len(c.messages),
            "messages": [_serialize_message(m) for m in c.messages],
            "created_at": c.created_at.isoformat(),
            "updated_at": c.updated_at.isoformat(),
        }
        for c in convs
    ]


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conv = (
        db.query(AssistantConversation)
        .filter(
            AssistantConversation.id == conversation_id,
            AssistantConversation.user_id == current_user.id,
        )
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {
        "id": conv.id,
        "title": conv.title,
        "context_service_slug": conv.context_service_slug,
        "context_incident_id": conv.context_incident_id,
        "total_tokens": conv.total_tokens,
        "total_cost_usd": conv.total_cost_usd,
        "mode_last_used": conv.mode_last_used,
        "messages": [_serialize_message(m) for m in conv.messages],
    }


@router.post("/feedback")
def record_message_feedback(
    payload: AssistantFeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Store thumbs up (1) / thumbs down (-1) feedback on a Drishti message for evaluation."""
    msg = (
        db.query(AssistantMessage)
        .join(AssistantConversation)
        .filter(
            AssistantMessage.id == payload.message_id,
            AssistantConversation.user_id == current_user.id,
        )
        .first()
    )
    if not msg:
        raise HTTPException(status_code=404, detail="Assistant message not found")
    if payload.rating not in (1, -1):
        raise HTTPException(status_code=400, detail="rating must be 1 or -1")

    msg.feedback = payload.rating
    msg.feedback_notes = payload.notes
    db.add(HumanFeedback(
        user_id=current_user.id,
        feedback_type="DRISHTI_CHAT_RATING",
        is_correct_root_cause=(payload.rating == 1),
        notes=payload.notes or f"Drishti message #{msg.id} rated {payload.rating}",
    ))
    db.commit()
    return {"status": "RECORDED", "message_id": msg.id, "rating": payload.rating}


@router.post("/propose-action")
def drishti_propose_action(
    payload: ProposeActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
):
    """Queue a remediation proposal into PENDING_APPROVAL. Viewers strictly blocked via RBAC."""
    toolkit = DrishtiToolKit(db, user=current_user, user_role=current_user.role.value)
    res = toolkit.propose_remediation_action(
        action_type=payload.action_type,
        target_resource=payload.target_resource,
        parameters=payload.parameters,
        rationale=payload.rationale,
        incident_id=payload.incident_id,
    )
    if res.get("status") in ("BLOCKED", "INVALID"):
        raise HTTPException(status_code=403 if res.get("status") == "BLOCKED" else 400, detail=res.get("error"))
    return res
