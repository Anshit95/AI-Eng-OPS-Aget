import logging
import os
import secrets
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("ops_agent")

# Ensure absolute project directory and data directory paths
BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DEFAULT_DB_PATH = (DATA_DIR / "ops_agent.db").as_posix()

WEAK_SECRET_SUBSTRINGS = ("change", "dev", "nexatech", "replace-with")


def _is_weak_secret(val: str) -> bool:
    if not val or len(val) < 32:
        return True
    low = val.lower()
    return any(tok in low for tok in WEAK_SECRET_SUBSTRINGS)


class Settings(BaseSettings):
    PROJECT_NAME: str = "AI Engineering Operations Agent"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Environment
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DEBUG: bool = os.getenv("DEBUG", "false").lower() == "true"

    # Database: Supports SQLite (default) and PostgreSQL
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

    # Security & Auth (no hardcoded fallback secret)
    SECRET_KEY: str = os.getenv("SECRET_KEY", "")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    REFRESH_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_MINUTES", str(60 * 24 * 7)))
    TRUSTED_PROXY_COUNT: int = int(os.getenv("TRUSTED_PROXY_COUNT", "0"))

    # Gemini AI & Model Routing
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
    GEMINI_FAST_MODEL: str = os.getenv("GEMINI_FAST_MODEL", "gemini-3.8-flash")
    GEMINI_STRONG_MODEL: str = os.getenv("GEMINI_STRONG_MODEL", "gemini-3.1-pro")
    EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "gemini-embedding-001")

    # Agent Budgets
    AGENT_MAX_STEPS: int = int(os.getenv("AGENT_MAX_STEPS", "10"))
    AGENT_MAX_TOKENS: int = int(os.getenv("AGENT_MAX_TOKENS", "32000"))
    AGENT_MAX_COST_USD: float = float(os.getenv("AGENT_MAX_COST_USD", "0.25"))

    # External Integrations (Optional - Simulator used when unset)
    PROMETHEUS_URL: str = os.getenv("PROMETHEUS_URL", "")
    SLACK_WEBHOOK_URL: str = os.getenv("SLACK_WEBHOOK_URL", "")
    SLACK_SIGNING_SECRET: str = os.getenv("SLACK_SIGNING_SECRET", "")
    REAL_REMEDIATION_BACKEND: str = os.getenv("REAL_REMEDIATION_BACKEND", "simulator")
    GITHUB_TOKEN: str = os.getenv("GITHUB_TOKEN", "")
    GITHUB_REPO: str = os.getenv("GITHUB_REPO", "")

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
    ]

    # Simulator & Demo Settings
    SIMULATOR_SEED: int = 42
    DEMO_MODE: bool = False
    DEMO_USER_PASSWORD: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


def validate_and_finalize_settings(cfg: Settings) -> Settings:
    env_mode = (cfg.ENVIRONMENT or "development").strip().lower()
    if env_mode == "production":
        if cfg.DEMO_MODE:
            logger.warning("DEMO_MODE=true is disallowed in production; forcing DEMO_MODE=false.")
            cfg.DEMO_MODE = False
        if _is_weak_secret(cfg.SECRET_KEY):
            raise RuntimeError(
                "FATAL: In ENVIRONMENT=production, SECRET_KEY must be set, >= 32 characters, "
                "and must not contain placeholder substrings ('change', 'dev', 'nexatech')."
            )
    else:
        if _is_weak_secret(cfg.SECRET_KEY):
            cfg.SECRET_KEY = secrets.token_urlsafe(48)
            logger.warning(
                "SECRET_KEY is missing or weak for development; generated an ephemeral per-process signing key."
            )
        if not cfg.SLACK_SIGNING_SECRET or _is_weak_secret(cfg.SLACK_SIGNING_SECRET):
            cfg.SLACK_SIGNING_SECRET = secrets.token_urlsafe(32)
            logger.warning(
                "SLACK_SIGNING_SECRET is unset or weak for development; generated an ephemeral per-process secret."
            )
    return cfg


settings = validate_and_finalize_settings(Settings())
