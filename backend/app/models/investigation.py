import enum
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Enum, Text
from sqlalchemy.orm import relationship
from backend.app.core.database import Base

class InvestigationStatus(str, enum.Enum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"

class ActionType(str, enum.Enum):
    ROLLBACK = "ROLLBACK"
    RESTART_SERVICE = "RESTART_SERVICE"
    ROTATE_CREDENTIALS = "ROTATE_CREDENTIALS"
    ISOLATE_POD = "ISOLATE_POD"
    APPLY_HOTFIX = "APPLY_HOTFIX"

class ActionStatus(str, enum.Enum):
    PROPOSED = "PROPOSED"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    EXECUTING = "EXECUTING"
    VERIFIED = "VERIFIED"
    FAILED = "FAILED"

class Investigation(Base):
    __tablename__ = "investigations"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=False, index=True)
    status = Column(Enum(InvestigationStatus), default=InvestigationStatus.IN_PROGRESS, nullable=False, index=True)
    summary = Column(Text, nullable=True)
    root_cause_hypotheses_json = Column(Text, nullable=True)
    evidence_citations_json = Column(Text, nullable=True)
    recommendations_json = Column(Text, nullable=True)
    confidence_score = Column(Float, default=0.0)
    token_usage_json = Column(Text, nullable=True)
    execution_mode = Column(String(50), default="DETERMINISTIC_FALLBACK", nullable=False)
    abstained = Column(Boolean, default=False, nullable=False)
    abstention_reason = Column(Text, nullable=True)
    impact_statement = Column(Text, nullable=True)
    critic_verdict_json = Column(Text, nullable=True)
    agent_traces_json = Column(Text, nullable=True)
    unsupported_claim_rate = Column(Float, default=0.0)
    needs_human_review = Column(Boolean, default=False, nullable=False)
    redaction_summary_json = Column(Text, nullable=True)
    cost_usd = Column(Float, default=0.0)
    latency_ms = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    incident = relationship("Incident", back_populates="investigations")
    actions = relationship("ActionRequest", back_populates="investigation")
    spans = relationship("AgentTraceSpan", back_populates="investigation", cascade="all, delete-orphan")

class ActionRequest(Base):
    __tablename__ = "action_requests"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"), nullable=True, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=True, index=True)
    action_type = Column(Enum(ActionType), nullable=False)
    target_resource = Column(String(200), nullable=False)
    parameters_json = Column(Text, nullable=True)
    status = Column(Enum(ActionStatus), default=ActionStatus.PROPOSED, nullable=False, index=True)
    requested_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    approved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    execution_result_json = Column(Text, nullable=True)
    verification_result_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="actions")
    incident = relationship("Incident", back_populates="actions")
    requested_by = relationship("User", foreign_keys=[requested_by_user_id], back_populates="actions_requested")
    approved_by = relationship("User", foreign_keys=[approved_by_user_id], back_populates="actions_approved")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    action = Column(String(100), nullable=False, index=True)
    resource_type = Column(String(100), nullable=False, index=True)
    resource_id = Column(String(100), nullable=True)
    details_json = Column(Text, nullable=True)
    ip_address = Column(String(45), default="127.0.0.1")
    prev_hash = Column(String(64), nullable=True)
    hash = Column(String(64), nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(64), unique=True, index=True, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class UsedSlackNonce(Base):
    __tablename__ = "used_slack_nonces"

    id = Column(Integer, primary_key=True, index=True)
    nonce = Column(String(128), unique=True, index=True, nullable=False)
    action_id = Column(Integer, nullable=False)
    approved_by_email = Column(String(120), nullable=False)
    used_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class SystemOperationalState(Base):
    __tablename__ = "system_operational_state"

    id = Column(Integer, primary_key=True, default=1)
    emergency_freeze_active = Column(Boolean, default=False, nullable=False)
    frozen_by = Column(String(120), nullable=True)
    frozen_at = Column(DateTime, nullable=True)
    freeze_reason = Column(Text, nullable=True)
    workspace_plan = Column(String(32), default="business", nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

class AgentTraceSpan(Base):
    __tablename__ = "agent_trace_spans"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"), nullable=True, index=True)
    agent_name = Column(String(80), nullable=False, index=True)
    span_name = Column(String(120), nullable=False)
    tool_name = Column(String(100), nullable=True)
    model_used = Column(String(80), nullable=True)
    latency_ms = Column(Integer, default=0)
    tokens_in = Column(Integer, default=0)
    tokens_out = Column(Integer, default=0)
    cost_usd = Column(Float, default=0.0)
    status = Column(String(30), default="OK")
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="spans")

class IncidentMemory(Base):
    __tablename__ = "incident_memories"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=True, index=True)
    service_slug = Column(String(100), nullable=False, index=True)
    symptoms_text = Column(Text, nullable=False)
    root_cause = Column(Text, nullable=False)
    action_taken = Column(String(100), nullable=True)
    outcome = Column(String(50), default="RESOLVED")
    human_decision = Column(String(50), default="APPROVED")
    embedding_json = Column(Text, nullable=True)
    feedback_score = Column(Float, default=1.0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class Postmortem(Base):
    __tablename__ = "postmortems"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=False, index=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"), nullable=True)
    title = Column(String(255), nullable=False)
    markdown_content = Column(Text, nullable=False)
    citations_json = Column(Text, nullable=True)
    verifier_passed = Column(Boolean, default=True)
    unsupported_claim_rate = Column(Float, default=0.0)
    engineer_edits = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

class AlertGroup(Base):
    __tablename__ = "alert_groups"

    id = Column(Integer, primary_key=True, index=True)
    group_key = Column(String(120), unique=True, index=True, nullable=False)
    title = Column(String(255), nullable=False)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=True)
    alert_count = Column(Integer, default=1, nullable=False)
    representative_incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=True)
    summary = Column(Text, nullable=True)
    alert_ids_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class HumanFeedback(Base):
    __tablename__ = "human_feedback"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"), nullable=True, index=True)
    action_id = Column(Integer, ForeignKey("action_requests.id"), nullable=True)
    postmortem_id = Column(Integer, ForeignKey("postmortems.id"), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    feedback_type = Column(String(50), nullable=False)
    is_correct_root_cause = Column(Boolean, nullable=True)
    corrected_root_cause = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
