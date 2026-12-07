from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from backend.app.core.database import get_db
from backend.app.core.config import settings
from backend.app.api.deps import require_role
from backend.app.models.user import User, UserRole

router = APIRouter()


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Unauthenticated health probe: returns status only, never internal error strings or environment metadata."""
    try:
        db.execute(text("SELECT 1"))
        return {"status": "healthy"}
    except Exception:
        return {"status": "degraded"}


@router.get("/details")
def admin_health_details(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
):
    """Administrator-only diagnostic details including environment and integration status."""
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    return {
        "status": "healthy" if db_ok else "degraded",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
        "database": "ok" if db_ok else "unhealthy",
        "gemini_api_configured": bool(settings.GEMINI_API_KEY),
    }


@router.get("/ready")
def readiness_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"ready": True}
    except Exception:
        return {"ready": False}
