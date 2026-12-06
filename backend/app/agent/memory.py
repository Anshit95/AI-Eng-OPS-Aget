import json
from datetime import datetime
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from backend.app.models.investigation import IncidentMemory, HumanFeedback, Investigation
from backend.app.rag.embeddings import embeddings_provider, cosine_similarity

def store_incident_episode(
    db: Session,
    incident_id: Optional[int],
    service_slug: str,
    symptoms_text: str,
    root_cause: str,
    action_taken: Optional[str] = None,
    outcome: str = "RESOLVED",
    human_decision: str = "APPROVED",
) -> IncidentMemory:
    """Persist a closed/resolved incident episode with symptom embedding for future recall."""
    vec = embeddings_provider.get_embedding(f"{service_slug} {symptoms_text} {root_cause}")
    mem = IncidentMemory(
        incident_id=incident_id,
        service_slug=service_slug,
        symptoms_text=symptoms_text,
        root_cause=root_cause,
        action_taken=action_taken,
        outcome=outcome,
        human_decision=human_decision,
        embedding_json=json.dumps(vec),
        feedback_score=1.2 if human_decision == "APPROVED" else 0.7,
        created_at=datetime.utcnow(),
    )
    db.add(mem)
    db.commit()
    db.refresh(mem)
    return mem

def recall_similar_incidents(
    db: Session,
    query_text: str,
    service_slug: Optional[str] = None,
    limit: int = 3,
    exclude_incident_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Retrieve top-k similar past incident episodes weighted by human feedback score."""
    q_vec = embeddings_provider.get_embedding(query_text)
    rows = db.query(IncidentMemory).all()
    scored = []
    for row in rows:
        if exclude_incident_id and row.incident_id == exclude_incident_id:
            continue
        if not row.embedding_json:
            continue
        try:
            r_vec = json.loads(row.embedding_json)
            sim = max(0.0, cosine_similarity(q_vec, r_vec))
            svc_bonus = 0.15 if service_slug and row.service_slug == service_slug else 0.0
            rank_score = (sim + svc_bonus) * max(0.2, row.feedback_score)
            if sim >= 0.15 or svc_bonus > 0:
                scored.append({
                    "memory_id": row.id,
                    "incident_id": row.incident_id,
                    "service_slug": row.service_slug,
                    "symptoms": row.symptoms_text,
                    "root_cause": row.root_cause,
                    "action_taken": row.action_taken,
                    "outcome": row.outcome,
                    "human_decision": row.human_decision,
                    "similarity": round(sim, 4),
                    "feedback_score": round(row.feedback_score, 3),
                    "rank_score": round(rank_score, 4),
                })
        except Exception:
            continue

    scored.sort(key=lambda x: x["rank_score"], reverse=True)
    return scored[:limit]

def record_human_feedback(
    db: Session,
    user_id: Optional[int],
    feedback_type: str,
    investigation_id: Optional[int] = None,
    action_id: Optional[int] = None,
    postmortem_id: Optional[int] = None,
    is_correct_root_cause: Optional[bool] = None,
    corrected_root_cause: Optional[str] = None,
    notes: Optional[str] = None,
) -> HumanFeedback:
    """Record human feedback and adjust IncidentMemory feedback weights."""
    fb = HumanFeedback(
        investigation_id=investigation_id,
        action_id=action_id,
        postmortem_id=postmortem_id,
        user_id=user_id,
        feedback_type=feedback_type,
        is_correct_root_cause=is_correct_root_cause,
        corrected_root_cause=corrected_root_cause,
        notes=notes,
        created_at=datetime.utcnow(),
    )
    db.add(fb)

    # Update corresponding memory weights if investigation is linked
    if investigation_id:
        inv = db.query(Investigation).filter(Investigation.id == investigation_id).first()
        if inv:
            mems = db.query(IncidentMemory).filter(IncidentMemory.incident_id == inv.incident_id).all()
            for m in mems:
                if is_correct_root_cause is True:
                    m.feedback_score = min(2.0, m.feedback_score + 0.25)
                elif is_correct_root_cause is False:
                    m.feedback_score = max(0.2, m.feedback_score - 0.35)
                    if corrected_root_cause:
                        m.root_cause = corrected_root_cause

    db.commit()
    db.refresh(fb)
    return fb

def get_learning_summary(db: Session) -> Dict[str, Any]:
    """Summarize what the system has learned from closed incidents and human feedback."""
    memories = db.query(IncidentMemory).order_by(IncidentMemory.created_at.desc()).all()
    feedbacks = db.query(HumanFeedback).order_by(HumanFeedback.created_at.desc()).all()
    rated = [f for f in feedbacks if f.is_correct_root_cause is not None]
    correct = sum(1 for f in rated if f.is_correct_root_cause)

    return {
        "total_episodes_stored": len(memories),
        "total_feedback_records": len(feedbacks),
        "human_verified_accuracy": round(correct / len(rated), 3) if rated else None,
        "recent_learnings": [
            {
                "memory_id": m.id,
                "service_slug": m.service_slug,
                "root_cause": m.root_cause,
                "action_taken": m.action_taken,
                "outcome": m.outcome,
                "feedback_score": round(m.feedback_score, 2),
            }
            for m in memories[:10]
        ],
    }
