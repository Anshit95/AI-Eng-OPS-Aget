import hashlib
import json
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.plans import require_plan_feature
from backend.app.models.investigation import (
    ActionRequest,
    ActionType,
    ActionStatus,
    AuditLog,
    UsedSlackNonce,
    SystemOperationalState,
)
from backend.app.models.user import User, UserRole
from backend.app.schemas.investigation import ActionResponse, ActionRequestCreate, ActionApprovalRequest
from backend.app.api.deps import get_current_user, require_role, record_audit
from backend.app.simulator.adapters import (
    NexaRemediationAdapter,
    GitHubActionsRemediationAdapter,
    RemediationAdapter,
)
from backend.app.integrations.slack import verify_approval_signature

router = APIRouter()


class SlackCallbackPayload(BaseModel):
    decision: str
    expires: int
    nonce: str
    sig: str
    approver_email: str


def _get_remediation_adapter(db: Session) -> RemediationAdapter:
    if settings.REAL_REMEDIATION_BACKEND == "github_actions":
        return GitHubActionsRemediationAdapter()
    return NexaRemediationAdapter(db)


def _get_or_init_freeze_state(db: Session) -> SystemOperationalState:
    state = db.query(SystemOperationalState).filter(SystemOperationalState.id == 1).first()
    if not state:
        state = SystemOperationalState(id=1, emergency_freeze_active=False)
        db.add(state)
        db.commit()
        db.refresh(state)
    return state


def _ensure_not_frozen(db: Session) -> None:
    state = _get_or_init_freeze_state(db)
    if state.emergency_freeze_active:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Cluster Emergency Freeze is active ({state.freeze_reason or 'all mutations halted'}). Proposals and executions are locked.",
        )


@router.get("/", response_model=List[ActionResponse])
def list_actions(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _plan: str = Depends(require_plan_feature("approval_queue")),
):
    query = db.query(ActionRequest)
    if status_filter:
        query = query.filter(ActionRequest.status == status_filter.upper())

    actions = query.order_by(ActionRequest.created_at.desc()).all()
    return [
        ActionResponse(
            id=a.id,
            investigation_id=a.investigation_id,
            incident_id=a.incident_id,
            action_type=a.action_type.value,
            target_resource=a.target_resource,
            status=a.status.value,
            parameters=json.loads(a.parameters_json or "{}"),
            requested_by_email=a.requested_by.email if a.requested_by else "system",
            approved_by_email=a.approved_by.email if a.approved_by else None,
            execution_result=json.loads(a.execution_result_json) if a.execution_result_json else None,
            verification_result=json.loads(a.verification_result_json) if a.verification_result_json else None,
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in actions
    ]


@router.post("/", response_model=ActionResponse)
def propose_action(
    request: Request,
    payload: ActionRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
    _plan: str = Depends(require_plan_feature("approval_queue")),
):
    _ensure_not_frozen(db)
    try:
        act_type = ActionType(payload.action_type)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid action_type: {payload.action_type}")

    action = ActionRequest(
        investigation_id=payload.investigation_id,
        incident_id=payload.incident_id,
        action_type=act_type,
        target_resource=payload.target_resource,
        parameters_json=json.dumps(payload.parameters),
        status=ActionStatus.PENDING_APPROVAL,
        requested_by_user_id=current_user.id,
    )
    db.add(action)
    db.commit()
    db.refresh(action)

    record_audit(
        db, current_user, "ACTION_PROPOSED", "ActionRequest", str(action.id),
        {"type": act_type.value, "target": payload.target_resource, "params": payload.parameters},
        request=request,
    )

    return ActionResponse(
        id=action.id,
        investigation_id=action.investigation_id,
        incident_id=action.incident_id,
        action_type=action.action_type.value,
        target_resource=action.target_resource,
        status=action.status.value,
        parameters=payload.parameters,
        requested_by_email=current_user.email,
        approved_by_email=None,
        execution_result=None,
        verification_result=None,
        created_at=action.created_at,
        updated_at=action.updated_at,
    )


@router.post("/{action_id}/approve", response_model=ActionResponse)
def review_action(
    request: Request,
    action_id: int,
    payload: ActionApprovalRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
    _plan: str = Depends(require_plan_feature("approval_queue")),
):
    action = db.query(ActionRequest).filter(ActionRequest.id == action_id).first()
    if not action:
        raise HTTPException(status_code=404, detail="Action request not found")

    if action.status != ActionStatus.PENDING_APPROVAL:
        raise HTTPException(status_code=400, detail=f"Action is not pending approval (current status: {action.status.value})")

    # Separation of duties: approver must not be the requester
    if action.requested_by_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Separation of duties violation: the requester cannot approve or reject their own action.",
        )

    action.approved_by_user_id = current_user.id
    action.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)

    if payload.approved:
        action.status = ActionStatus.APPROVED
        record_audit(db, current_user, "ACTION_APPROVED", "ActionRequest", str(action.id), request=request)
    else:
        action.status = ActionStatus.REJECTED
        exec_meta = {"rejection_reason": payload.rejection_reason or "Rejected by administrator"}
        action.execution_result_json = json.dumps(exec_meta)
        record_audit(db, current_user, "ACTION_REJECTED", "ActionRequest", str(action.id), exec_meta, request=request)

    db.commit()
    db.refresh(action)

    return ActionResponse(
        id=action.id,
        investigation_id=action.investigation_id,
        incident_id=action.incident_id,
        action_type=action.action_type.value,
        target_resource=action.target_resource,
        status=action.status.value,
        parameters=json.loads(action.parameters_json or "{}"),
        requested_by_email=action.requested_by.email if action.requested_by else "system",
        approved_by_email=current_user.email,
        execution_result=json.loads(action.execution_result_json) if action.execution_result_json else None,
        verification_result=None,
        created_at=action.created_at,
        updated_at=action.updated_at,
    )


@router.post("/{action_id}/execute", response_model=ActionResponse)
def execute_action(
    request: Request,
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR, UserRole.ENGINEER])),
    _plan: str = Depends(require_plan_feature("approval_queue")),
):
    _ensure_not_frozen(db)
    action = db.query(ActionRequest).filter(ActionRequest.id == action_id).first()
    if not action:
        raise HTTPException(status_code=404, detail="Action request not found")

    if action.status != ActionStatus.APPROVED:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot execute action. Status must be APPROVED, but current status is {action.status.value}",
        )

    action.status = ActionStatus.EXECUTING
    db.commit()

    adapter = _get_remediation_adapter(db)
    params = json.loads(action.parameters_json or "{}")
    success = False
    exec_res = {}
    verif_res = {}

    try:
        if action.action_type == ActionType.ROLLBACK:
            target_version = params.get("target_version")
            if not target_version:
                raise ValueError("Missing 'target_version' parameter for rollback")
            success, exec_res, verif_res = adapter.execute_rollback(action.target_resource, target_version)
        elif action.action_type == ActionType.ROTATE_CREDENTIALS:
            success, exec_res, verif_res = adapter.execute_credential_rotation(action.target_resource)
        elif action.action_type == ActionType.APPLY_HOTFIX:
            cve_id = params.get("cve_id", "CVE-2024-21626")
            fixed_version = params.get("fixed_version", "v1.1.12")
            success, exec_res, verif_res = adapter.execute_hotfix_patch(action.target_resource, cve_id, fixed_version)
        else:
            exec_res = {"status": "SUCCESS", "message": f"Action {action.action_type.value} dispatched."}
            verif_res = {"verified": True, "health": "HEALTHY"}
            success = True

        action.status = ActionStatus.VERIFIED if success else ActionStatus.FAILED
        action.execution_result_json = json.dumps(exec_res)
        action.verification_result_json = json.dumps(verif_res)
        action.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
        db.commit()

        record_audit(
            db, current_user, "ACTION_EXECUTED", "ActionRequest", str(action.id),
            {"status": action.status.value, "verification": verif_res}, request=request,
        )
    except Exception as e:
        action.status = ActionStatus.FAILED
        action.execution_result_json = json.dumps({"error": str(e)})
        action.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
        db.commit()
        record_audit(
            db, current_user, "ACTION_EXECUTION_FAILED", "ActionRequest", str(action.id),
            {"error": str(e)}, request=request,
        )

    return ActionResponse(
        id=action.id,
        investigation_id=action.investigation_id,
        incident_id=action.incident_id,
        action_type=action.action_type.value,
        target_resource=action.target_resource,
        status=action.status.value,
        parameters=params,
        requested_by_email=action.requested_by.email if action.requested_by else "system",
        approved_by_email=action.approved_by.email if action.approved_by else None,
        execution_result=exec_res,
        verification_result=verif_res,
        created_at=action.created_at,
        updated_at=action.updated_at,
    )


@router.post("/{action_id}/dry-run")
def dry_run_action(
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _plan: str = Depends(require_plan_feature("approval_queue")),
):
    """Preview blast radius, reversibility, and pre-flight checks before approval."""
    action = db.query(ActionRequest).filter(ActionRequest.id == action_id).first()
    if not action:
        raise HTTPException(status_code=404, detail="Action request not found")
    adapter = _get_remediation_adapter(db)
    params = json.loads(action.parameters_json or "{}")
    return adapter.dry_run(action.action_type.value, action.target_resource, params)


@router.post("/{action_id}/slack-callback")
def slack_signed_callback(
    request: Request,
    action_id: int,
    payload: SlackCallbackPayload,
    db: Session = Depends(get_db),
    _plan: str = Depends(require_plan_feature("slack")),
):
    """
    Handle single-use HMAC-signed approve/reject POST callbacks from Slack.
    Requires decision in {'approve', 'reject'}, single-use nonce, active Administrator user,
    and separation of duties (approver != requester).
    """
    if payload.decision not in {"approve", "reject"}:
        raise HTTPException(status_code=400, detail="decision must be 'approve' or 'reject'")

    if not verify_approval_signature(
        action_id, payload.decision, payload.expires, payload.sig,
        nonce=payload.nonce, approver_email=payload.approver_email,
    ):
        raise HTTPException(status_code=403, detail="Invalid or expired approval signature")

    if db.query(UsedSlackNonce).filter(UsedSlackNonce.nonce == payload.nonce).first():
        raise HTTPException(status_code=409, detail="Signature nonce already consumed (replay rejected)")

    approver = db.query(User).filter(User.email == payload.approver_email).first()
    if not approver or not approver.is_active or approver.role != UserRole.ADMINISTRATOR:
        raise HTTPException(status_code=403, detail="Slack callback requires an active Administrator account")

    action = db.query(ActionRequest).filter(ActionRequest.id == action_id).first()
    if not action:
        raise HTTPException(status_code=404, detail="Action request not found")
    if action.status != ActionStatus.PENDING_APPROVAL:
        raise HTTPException(status_code=400, detail=f"Action already in status {action.status.value}")
    if action.requested_by_user_id == approver.id:
        raise HTTPException(status_code=403, detail="Separation of duties violation: requester cannot approve own action")

    db.add(UsedSlackNonce(nonce=payload.nonce, action_id=action.id, approved_by_email=approver.email))
    action.approved_by_user_id = approver.id
    action.status = ActionStatus.APPROVED if payload.decision == "approve" else ActionStatus.REJECTED
    action.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()

    record_audit(
        db, approver, f"SLACK_SIGNED_{action.status.value}", "ActionRequest", str(action.id),
        {"decision": payload.decision, "nonce": payload.nonce}, request=request,
    )
    return {"action_id": action.id, "status": action.status.value, "verified_signature": True, "approved_by": approver.email}


@router.post("/emergency-freeze")
def toggle_emergency_freeze(
    request: Request,
    freeze: bool,
    reason: Optional[str] = "Emergency administrative freeze on automated actions",
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
):
    """Administrator Killswitch persisted in DB across workers."""
    state = _get_or_init_freeze_state(db)
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    state.emergency_freeze_active = freeze
    state.frozen_by = current_user.email if freeze else None
    state.frozen_at = now_naive if freeze else None
    state.freeze_reason = reason if freeze else None
    state.updated_at = now_naive
    db.commit()

    record_audit(
        db, current_user, "EMERGENCY_FREEZE_TOGGLED", "System", "Cluster",
        {"freeze_active": freeze, "reason": reason}, request=request,
    )

    return {
        "emergency_freeze_active": freeze,
        "message": "Emergency freeze activated across all services." if freeze else "Emergency freeze lifted. Normal operations resumed.",
        "updated_by": current_user.email,
        "timestamp": now_naive.isoformat(),
    }


@router.get("/freeze-status")
def get_freeze_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Check persisted DB cluster freeze killswitch status."""
    state = _get_or_init_freeze_state(db)
    return {
        "emergency_freeze_active": bool(state.emergency_freeze_active),
        "frozen_by": state.frozen_by,
        "frozen_at": state.frozen_at.isoformat() if state.frozen_at else None,
        "freeze_reason": state.freeze_reason,
    }


@router.get("/audit-stream")
def get_cryptographic_audit_stream(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR])),
    _plan: str = Depends(require_plan_feature("audit_log")),
):
    """
    Verify and return stored SHA-256 hash-chained audit logs (restricted from Viewer role).
    Verifies stored `hash` and `prev_hash` linkage rather than recomputing fresh chains.
    """
    logs = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    logs_ordered = list(reversed(logs))
    user_map = {u.id: u.email for u in db.query(User).all()}

    chained_entries = []
    chain_valid = True
    expected_prev = None

    for entry in logs_ordered:
        if entry.hash and entry.prev_hash is not None:
            raw_string = f"{entry.id}:{entry.timestamp.isoformat()}:{entry.action}:{entry.user_id}:{entry.prev_hash}"
            expected_hash = hashlib.sha256(raw_string.encode("utf-8")).hexdigest()
            entry_hash_ok = (expected_hash == entry.hash)
            prev_link_ok = True if expected_prev is None else (entry.prev_hash == expected_prev)
            if not (entry_hash_ok and prev_link_ok):
                chain_valid = False
            expected_prev = entry.hash
        else:
            chain_valid = False

        chained_entries.append({
            "id": entry.id,
            "timestamp": entry.timestamp.isoformat(),
            "action": entry.action,
            "resource_type": entry.resource_type,
            "resource_id": entry.resource_id,
            "user_email": user_map.get(entry.user_id, "system") if entry.user_id else "system",
            "ip_address": entry.ip_address,
            "details": json.loads(entry.details_json or "{}"),
            "prev_hash": entry.prev_hash,
            "hash": entry.hash,
        })

    return {
        "chain_valid": chain_valid,
        "integrity_verified": chain_valid,
        "algorithm": "SHA-256",
        "records": list(reversed(chained_entries)),
    }
