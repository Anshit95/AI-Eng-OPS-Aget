from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from backend.app.core.database import get_db
from backend.app.core.config import settings
from backend.app.api.deps import get_current_user, require_role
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


@router.get("/integrations")
def get_integrations_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return true configuration status (connected, not configured, or planned) for every integration."""
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    is_pg = not settings.DATABASE_URL.startswith("sqlite")
    gh_connected = (
        settings.REAL_REMEDIATION_BACKEND == "github_actions"
        and bool(settings.GITHUB_TOKEN)
        and bool(settings.GITHUB_REPO)
    )

    return {
        "integrations": [
            {
                "id": "gemini",
                "name": "Google Gemini AI",
                "category": "AI & Embeddings",
                "status": "connected" if settings.GEMINI_API_KEY else "not configured",
                "detail": (
                    f"Using {settings.GEMINI_FAST_MODEL} / {settings.GEMINI_STRONG_MODEL} and {settings.EMBEDDING_MODEL}"
                    if settings.GEMINI_API_KEY
                    else "Running in Limited Mode (deterministic tools + hybrid RAG). Set GEMINI_API_KEY to enable."
                ),
            },
            {
                "id": "database",
                "name": "PostgreSQL / SQLite Storage",
                "category": "Persistence",
                "status": "connected" if db_ok else "not configured",
                "detail": "PostgreSQL (pgvector)" if is_pg else "Local SQLite operational database",
            },
            {
                "id": "prometheus",
                "name": "Prometheus Metrics",
                "category": "Telemetry",
                "status": "connected" if settings.PROMETHEUS_URL else "not configured",
                "detail": (
                    "Connected to PROMETHEUS_URL"
                    if settings.PROMETHEUS_URL
                    else "Using simulated NexaTech telemetry series. Set PROMETHEUS_URL to connect."
                ),
            },
            {
                "id": "slack",
                "name": "Slack Approvals",
                "category": "Notifications & Governance",
                "status": "connected" if settings.SLACK_WEBHOOK_URL else "not configured",
                "detail": (
                    "Webhook notifications & HMAC-signed callbacks active"
                    if settings.SLACK_WEBHOOK_URL
                    else "Using in-app Approval Queue. Set SLACK_WEBHOOK_URL to connect."
                ),
            },
            {
                "id": "github_actions",
                "name": "GitHub Actions Remediation",
                "category": "Execution",
                "status": "connected" if gh_connected else "not configured",
                "detail": (
                    f"Dispatching workflows to {settings.GITHUB_REPO}"
                    if gh_connected
                    else "Using simulated NexaRemediationAdapter. Set REAL_REMEDIATION_BACKEND=github_actions, GITHUB_TOKEN, GITHUB_REPO."
                ),
            },
            {
                "id": "pagerduty",
                "name": "PagerDuty / Opsgenie Webhooks",
                "category": "Alert Ingestion",
                "status": "planned",
                "detail": "Scheduled for a future release. Currently ingests simulated alerts.",
            },
        ]
    }
