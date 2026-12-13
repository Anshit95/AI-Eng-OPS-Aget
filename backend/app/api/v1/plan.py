from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, record_audit, require_role
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.plans import (
    PLAN_CATALOG,
    get_workspace_plan,
    get_workspace_usage,
    set_workspace_plan,
)
from backend.app.models.user import User, UserRole
from backend.app.simulator.seed import seed_database

router = APIRouter()


class PlanSwitchRequest(BaseModel):
    plan: str


@router.get("/pricing")
def get_pricing_catalog():
    """Public pricing and plan feature catalog."""
    return {
        "currency": "USD",
        "billing_unit": "per user per month",
        "plans": [PLAN_CATALOG["starter"], PLAN_CATALOG["pro"], PLAN_CATALOG["business"]],
    }


@router.get("/current")
def get_current_plan_and_usage(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return active workspace plan, feature entitlements, and real usage counters."""
    return get_workspace_usage(db)


@router.post("/switch")
def switch_workspace_plan(
    request: Request,
    payload: PlanSwitchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
):
    """Administrator-only plan switcher. Never deletes data or locks out users."""
    try:
        new_plan = set_workspace_plan(db, payload.plan, updated_by=current_user.email)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    record_audit(
        db,
        current_user,
        "WORKSPACE_PLAN_SWITCHED",
        "Workspace",
        "default",
        {"plan": new_plan},
        request=request,
    )
    return get_workspace_usage(db)


@router.post("/reset-demo")
def reset_demo_data(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
):
    """Reset simulator data in DEMO_MODE while preserving current plan and unlocked demo accounts."""
    if not settings.DEMO_MODE:
        raise HTTPException(
            status_code=403,
            detail="Demo reset is only available when DEMO_MODE is enabled.",
        )

    active_plan = get_workspace_plan(db)
    seed_database(reset=False, seed=settings.SIMULATOR_SEED)
    set_workspace_plan(db, active_plan, updated_by=current_user.email)

    record_audit(
        db,
        current_user,
        "DEMO_DATA_RESET",
        "Workspace",
        "default",
        {"preserved_plan": active_plan},
        request=request,
    )
    return {
        "status": "RESET_COMPLETE",
        "plan": active_plan,
        "message": "Demo data refreshed and all 4 demo accounts remain unlocked.",
    }
