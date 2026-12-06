from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from backend.app.core.database import Base


class AssistantConversation(Base):
    __tablename__ = "assistant_conversations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False, default="New Drishti Session")
    context_service_slug = Column(String(100), nullable=True)
    context_incident_id = Column(Integer, nullable=True)
    total_tokens = Column(Integer, default=0, nullable=False)
    total_cost_usd = Column(Float, default=0.0, nullable=False)
    mode_last_used = Column(String(50), default="LIMITED_MODE", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    user = relationship("User")
    messages = relationship(
        "AssistantMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AssistantMessage.created_at.asc()",
    )


class AssistantMessage(Base):
    __tablename__ = "assistant_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("assistant_conversations.id"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # "user" | "assistant"
    content = Column(Text, nullable=False)
    execution_mode = Column(String(50), default="LIMITED_MODE", nullable=False)  # LIVE_GENAI | LIMITED_MODE | POLICY_GUARD
    model_used = Column(String(100), nullable=True)
    tools_called_json = Column(Text, nullable=True)       # JSON list[{tool, args, evidence_id, status}]
    citations_json = Column(Text, nullable=True)          # JSON list[{evidence_id, source_type, reference, finding}]
    verifier_result_json = Column(Text, nullable=True)    # JSON {passed, citation_valid, unsupported_claim_rate, flagged_claims}
    proposed_action_json = Column(Text, nullable=True)    # Optional action proposal payload (requires approval)
    abstained = Column(Boolean, default=False, nullable=False)
    tokens_in = Column(Integer, default=0, nullable=False)
    tokens_out = Column(Integer, default=0, nullable=False)
    cost_usd = Column(Float, default=0.0, nullable=False)
    latency_ms = Column(Integer, default=0, nullable=False)
    feedback = Column(Integer, nullable=True)             # 1 (thumbs up) | -1 (thumbs down) | None
    feedback_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    conversation = relationship("AssistantConversation", back_populates="messages")
