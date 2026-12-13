from datetime import datetime, timezone
from typing import Any, Dict, Optional
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.investigation import Investigation, SystemOperationalState
from backend.app.models.service import Service
from backend.app.models.user import User

SERVICE_ACCOUNT_EMAILS = ("svc-deploy-worker@nexatech.internal",)
WORKSPACE_PLAN_KEY = "workspace_plan"

PLAN_CATALOG: Dict[str, Dict[str, Any]] = {
    "starter": {
        "id": "starter",
        "name": "Starter",
        "price_monthly_usd": 0,
        "price_yearly_monthly_usd": 0,
        "tagline": "Core incident triage and Drishti Q&A for small teams.",
        "limits": {
            "users": 3,
            "services": 3,
            "investigations_per_month": 20,
        },
        "features": [
            "dashboard",
            "incidents",
            "knowledge_base",
            "ask_drishti",
        ],
        "highlights": [
            "Up to 3 users & 3 services",
            "20 AI investigations / workspace / month",
            "Dashboard, Incidents, Knowledge Base, Ask Drishti",
        ],
    },
    "pro": {
        "id": "pro",
        "name": "Pro",
        "price_monthly_usd": 29,
        "price_yearly_monthly_usd": 24,
        "tagline": "Approval-gated rollbacks, deployment risk, and postmortem reports.",
        "limits": {
            "users": 25,
            "services": 25,
            "investigations_per_month": 300,
        },
        "features": [
            "dashboard",
            "incidents",
            "knowledge_base",
            "ask_drishti",
            "reports",
            "deployment_risk",
            "slack",
            "approval_queue",
        ],
        "highlights": [
            "Up to 25 users & 25 services",
            "300 AI investigations / workspace / month",
            "Adds Reports, Deployment Risk, Slack & Approval Queue",
        ],
    },
    "business": {
        "id": "business",
        "name": "Business",
        "price_monthly_usd": 59,
        "price_yearly_monthly_usd": 49,
        "tagline": "Full security intelligence, immutable audit log, and model evals.",
        "limits": {
            "users": None,
            "services": None,
            "investigations_per_month": 2000,
        },
        "features": [
            "dashboard",
            "incidents",
            "knowledge_base",
            "ask_drishti",
            "reports",
            "deployment_risk",
            "slack",
            "approval_queue",
            "security_intelligence",
            "audit_log",
            "model_evaluation",
        ],
        "highlights": [
            "Unlimited users & services",
            "2,000 AI investigations / workspace / month",
            "Adds Security Intelligence, Audit Log & Model Evaluation",
        ],
    },
}

FEATURE_MIN_PLAN: Dict[str, str] = {
    "dashboard": "starter",
    "incidents": "starter",
    "knowledge_base": "starter",
    "ask_drishti": "starter",
    "reports": "pro",
    "deployment_risk": "pro",
    "slack": "pro",
    "approval_queue": "pro",
    "security_intelligence": "business",
    "audit_log": "business",
    "model_evaluation": "business",
}


def get_workspace_plan(db: Session) -> str:
    row = (
        db.query(SystemOperationalState)
        .filter(SystemOperationalState.id == 1)
        .first()
    )
    if row and getattr(row, "workspace_plan", None) in PLAN_CATALOG:
        return row.workspace_plan
    return "business" if settings.DEMO_MODE else "starter"


def set_workspace_plan(db: Session, plan_id: str, updated_by: str) -> str:
    normalized = (plan_id or "").strip().lower()
    if normalized not in PLAN_CATALOG:
        raise ValueError(f"Unknown plan: {plan_id}")
    row = (
        db.query(SystemOperationalState)
        .filter(SystemOperationalState.id == 1)
        .first()
    )
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if not row:
        row = SystemOperationalState(
            id=1,
            emergency_freeze_active=False,
            workspace_plan=normalized,
            updated_at=now,
        )
        db.add(row)
    else:
        row.workspace_plan = normalized
        row.updated_at = now
    db.commit()
    return normalized


def get_workspace_usage(db: Session) -> Dict[str, Any]:
    plan_id = get_workspace_plan(db)
    plan_info = PLAN_CATALOG[plan_id]

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    users_count = (
        db.query(User)
        .filter(User.is_active == True, User.email.notin_(SERVICE_ACCOUNT_EMAILS))
        .count()
    )
    services_count = db.query(Service).count()
    investigations_month = (
        db.query(Investigation).filter(Investigation.created_at >= month_start).count()
    )

    return {
        "plan": plan_id,
        "plan_name": plan_info["name"],
        "price_monthly_usd": plan_info["price_monthly_usd"],
        "price_yearly_monthly_usd": plan_info["price_yearly_monthly_usd"],
        "limits": plan_info["limits"],
        "usage": {
            "users": users_count,
            "services": services_count,
            "investigations_this_month": investigations_month,
        },
        "features": plan_info["features"],
        "demo_mode": bool(settings.DEMO_MODE),
    }


def require_plan_feature(feature: str):
    """Enforce workspace plan feature gating independently of RBAC roles."""
    def dependency(db: Session = Depends(get_db)):
        plan_id = get_workspace_plan(db)
        allowed_features = PLAN_CATALOG[plan_id]["features"]
        if feature not in allowed_features:
            min_plan = FEATURE_MIN_PLAN.get(feature, "pro")
            min_name = PLAN_CATALOG[min_plan]["name"]
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Plan limit: '{feature.replace('_', ' ')}' requires the {min_name} plan (current plan: {PLAN_CATALOG[plan_id]['name']}).",
            )
        return plan_id

    return dependency


def check_user_limit(db: Session) -> None:
    usage = get_workspace_usage(db)
    limit = usage["limits"]["users"]
    if limit is not None and usage["usage"]["users"] >= limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Plan user limit reached ({usage['usage']['users']}/{limit} on {usage['plan_name']} plan). Upgrade to add more users.",
        )


def check_service_limit(db: Session) -> None:
    usage = get_workspace_usage(db)
    limit = usage["limits"]["services"]
    if limit is not None and usage["usage"]["services"] >= limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Plan service limit reached ({usage['usage']['services']}/{limit} on {usage['plan_name']} plan). Upgrade to register more services.",
        )


def check_investigation_limit(db: Session) -> None:
    usage = get_workspace_usage(db)
    limit = usage["limits"]["investigations_per_month"]
    if limit is not None and usage["usage"]["investigations_this_month"] >= limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Monthly AI investigation limit reached ({usage['usage']['investigations_this_month']}/{limit} on {usage['plan_name']} plan).",
        )
