import hmac
from pathlib import Path
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.app.core.config import settings
from backend.app.core.database import engine, Base, SessionLocal, ensure_schema_columns
from backend.app.core.rate_limit import global_rate_limiter, auth_rate_limiter
from backend.app.api.deps import ACCESS_COOKIE_NAME
import backend.app.models  # ensure models are discovered
from backend.app.rag.retriever import index_all_documents

# Import API Routers
from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.health import router as health_router
from backend.app.api.v1.dashboard import router as dashboard_router
from backend.app.api.v1.services import router as services_router
from backend.app.api.v1.incidents import router as incidents_router
from backend.app.api.v1.investigations import router as investigations_router
from backend.app.api.v1.logs_metrics import router as logs_metrics_router
from backend.app.api.v1.deployments import router as deployments_router
from backend.app.api.v1.security import router as security_router
from backend.app.api.v1.actions import router as actions_router
from backend.app.api.v1.ml_models import router as ml_router
from backend.app.api.v1.knowledge import router as knowledge_router
from backend.app.api.v1.agent import router as agent_router
from backend.app.api.v1.evaluation import router as evaluation_router
from backend.app.api.v1.assistant import router as assistant_router
from backend.app.api.v1.plan import router as plan_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("ops_agent")


def apply_security_headers(response: Response) -> Response:
    """Attach hardened HTTP security headers to every response (including 429 errors)."""
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: https:; "
        "connect-src 'self' ws: wss:; "
        "object-src 'none'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "frame-ancestors 'none';"
    )
    if (settings.ENVIRONMENT or "").strip().lower() == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing operational database schema...")
    Base.metadata.create_all(bind=engine)
    ensure_schema_columns()
    db = SessionLocal()
    try:
        count = index_all_documents(db)
        if count > 0:
            logger.info(f"Indexed {count} RAG document chunks on startup.")
    except Exception as e:
        logger.warning(f"RAG startup indexing note: {e}")
    finally:
        db.close()
    logger.info(f"AI Engineering Operations Agent backend started in {settings.ENVIRONMENT} mode.")
    yield
    logger.info("Shutting down AI Engineering Operations Agent backend.")


def create_app() -> FastAPI:
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"
    application = FastAPI(
        title=settings.PROJECT_NAME,
        version=settings.VERSION,
        description="Enterprise AI Operations Agent with AI Security Engineering & Security Intelligence",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        openapi_url=None if is_prod else "/openapi.json",
        lifespan=lifespan,
    )

    # Explicit CORS methods and headers (no wildcards)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
    )

    CSRF_EXEMPT_PATHS = {
        "/api/v1/auth/login",
        "/api/v1/auth/login/json",
        "/api/v1/auth/refresh",
    }

    @application.middleware("http")
    async def security_middleware(request: Request, call_next):
        path = request.url.path

        # Rate limiting (returns 429 JSONResponse cleanly with security headers)
        if path.startswith("/api/"):
            if path.startswith("/api/v1/auth/login"):
                ok, retry_after = auth_rate_limiter.check_middleware_limit(request, custom_limit=30)
            else:
                ok, retry_after = global_rate_limiter.check_middleware_limit(request, custom_limit=300)
            if not ok:
                resp_429 = JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": "Rate limit exceeded. Please retry after the backoff period."},
                    headers={"Retry-After": str(retry_after)},
                )
                return apply_security_headers(resp_429)

        # CSRF double-submit check for cookie-authenticated state-changing browser requests
        if (
            request.method in ("POST", "PUT", "PATCH", "DELETE")
            and path.startswith("/api/")
            and path not in CSRF_EXEMPT_PATHS
            and not path.endswith("/slack-callback")
            and not request.headers.get("authorization")
            and ACCESS_COOKIE_NAME in request.cookies
        ):
            csrf_cookie = request.cookies.get("ops_csrf_token", "")
            csrf_header = request.headers.get("x-csrf-token", "")
            if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
                resp_403 = JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={"detail": "CSRF verification failed."},
                )
                return apply_security_headers(resp_403)

        response = await call_next(request)
        return apply_security_headers(response)

    @application.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled error processing {request.method} {request.url.path}: {exc}", exc_info=True)
        resp = JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An internal operational error occurred. Details have been logged for forensic audit."},
        )
        return apply_security_headers(resp)

    @application.get("/health", tags=["Health"])
    def root_health():
        return {"status": "healthy"}

    api_v1 = settings.API_V1_STR
    application.include_router(auth_router, prefix=f"{api_v1}/auth", tags=["Authentication & RBAC"])
    application.include_router(health_router, prefix=f"{api_v1}/health", tags=["Health & Readiness"])
    application.include_router(dashboard_router, prefix=f"{api_v1}/dashboard", tags=["Dashboard & Operations"])
    application.include_router(services_router, prefix=f"{api_v1}/services", tags=["Services & Infrastructure"])
    application.include_router(incidents_router, prefix=f"{api_v1}/incidents", tags=["Incidents & Timelines"])
    application.include_router(investigations_router, prefix=f"{api_v1}/investigations", tags=["AI Investigations"])
    application.include_router(logs_metrics_router, prefix=f"{api_v1}/observability", tags=["Telemetry & Logs"])
    application.include_router(deployments_router, prefix=f"{api_v1}/deployments", tags=["Deployments & Git"])
    application.include_router(security_router, prefix=f"{api_v1}/security", tags=["Security Intelligence & IAM"])
    application.include_router(actions_router, prefix=f"{api_v1}/actions", tags=["Remediation & Approval Queue"])
    application.include_router(ml_router, prefix=f"{api_v1}/ml", tags=["Machine Learning Pipelines"])
    application.include_router(knowledge_router, prefix=f"{api_v1}/knowledge", tags=["RAG Knowledge Base"])
    application.include_router(agent_router, prefix=f"{api_v1}/agent", tags=["Google ADK Agent Orchestration"])
    application.include_router(evaluation_router, prefix=f"{api_v1}/evaluation", tags=["Benchmark & Evaluation Runs"])
    application.include_router(assistant_router, prefix=f"{api_v1}/assistant", tags=["Drishti AI Incident Copilot"])
    application.include_router(plan_router, prefix=f"{api_v1}/plan", tags=["Workspace Plans & Usage"])

    # Frontend serving
    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if frontend_dist.is_dir():
        assets_dir = frontend_dist / "assets"
        if assets_dir.is_dir():
            application.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

        @application.get("/", include_in_schema=False)
        async def serve_frontend():
            return FileResponse(str(frontend_dist / "index.html"))

        @application.get("/{full_path:path}", include_in_schema=False)
        async def serve_react_routes(full_path: str):
            if full_path == "api" or full_path.startswith("api/"):
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
            requested_file = (frontend_dist / full_path).resolve()
            if requested_file.is_file() and requested_file.is_relative_to(frontend_dist.resolve()):
                return FileResponse(str(requested_file))
            return FileResponse(str(frontend_dist / "index.html"))

    return application


app = create_app()
