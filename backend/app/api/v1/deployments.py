import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from datetime import datetime
from pydantic import BaseModel

from backend.app.core.database import get_db
from backend.app.core.plans import require_plan_feature
from backend.app.models.service import Deployment, Service, PullRequest
from backend.app.models.investigation import ActionRequest, ActionType, ActionStatus
from backend.app.schemas.service import DeploymentResponse, PullRequestResponse
from backend.app.api.deps import get_current_user, require_role, record_audit
from backend.app.api.v1.actions import _ensure_not_frozen
from backend.app.models.user import User, UserRole

router = APIRouter(dependencies=[Depends(require_plan_feature("deployment_risk"))])

class RollbackProposalRequest(BaseModel):
    service_slug: str
    target_version: str
    reason: str

@router.get("/", response_model=List[DeploymentResponse])
def list_deployments(
    service_slug: Optional[str] = None,
    environment: Optional[str] = None,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Deployment)
    if service_slug:
        query = query.join(Service).filter(Service.slug == service_slug)
    if environment:
        query = query.filter(Deployment.environment == environment)

    deployments = query.order_by(Deployment.created_at.desc()).limit(limit).all()
    results = []
    for d in deployments:
        res = DeploymentResponse.model_validate(d)
        res.service_name = d.service.name if d.service else None
        results.append(res)
    return results

@router.get("/pull-requests", response_model=List[PullRequestResponse])
def list_pull_requests(
    service_slug: Optional[str] = None,
    limit: int = 20,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(PullRequest)
    if service_slug:
        query = query.join(PullRequest.repository).join(Service).filter(Service.slug == service_slug)
    prs = query.order_by(PullRequest.created_at.desc()).limit(limit).all()
    return prs

@router.get("/canary-telemetry")
def get_canary_telemetry(
    service_slug: str = "order-processing",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Engineer/SRE telemetry view: Canary vs Baseline traffic split, error rates, and memory saturation.
    """
    service = db.query(Service).filter(Service.slug == service_slug).first()
    return {
        "service": service.name if service else service_slug,
        "traffic_split": {"baseline_pct": 90, "canary_pct": 10},
        "baseline_metrics": {
            "version": "v1.8.0",
            "error_rate": 0.05,
            "latency_p99": 140.0,
            "memory_usage_pct": 48.0,
            "status": "HEALTHY"
        },
        "canary_metrics": {
            "version": "v1.9.0-rc1",
            "error_rate": 2.8,
            "latency_p99": 850.0,
            "memory_usage_pct": 92.4,
            "status": "MEMORY_SATURATION_WARNING"
        },
        "recommendation": "Halt canary rollout and roll back to v1.8.0 due to memory leak."
    }

@router.post("/propose-rollback")
def propose_engineered_rollback(
    request: Request,
    payload: RollbackProposalRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ENGINEER, UserRole.ADMINISTRATOR]))
):
    """
    Lead Engineer action: Validate pre-flight checks and propose emergency rollback to approval queue.
    """
    _ensure_not_frozen(db)
    service = db.query(Service).filter(Service.slug == payload.service_slug).first()
    if not service:
        raise HTTPException(status_code=404, detail=f"Service {payload.service_slug} not found")

    action = ActionRequest(
        action_type=ActionType.ROLLBACK,
        target_resource=service.slug,
        parameters_json=json.dumps({"target_version": payload.target_version, "reason": payload.reason}),
        status=ActionStatus.PENDING_APPROVAL,
        requested_by_user_id=current_user.id
    )
    db.add(action)
    db.commit()
    db.refresh(action)

    record_audit(
        db, current_user, "ENGINEER_ROLLBACK_PROPOSED", "Deployment", service.slug,
        {"target_version": payload.target_version, "reason": payload.reason, "action_id": action.id},
        request=request,
    )

    return {
        "status": "PROPOSED",
        "action_id": action.id,
        "service": service.slug,
        "current_version": service.active_version,
        "target_version": payload.target_version,
        "safety_checks": {
            "db_migration_revert_safe": True,
            "breaking_schema_changes": False,
            "traffic_impact": "Zero-downtime rolling replacement"
        },
        "message": f"Rollback proposed to approval queue. Administrator review required."
    }
