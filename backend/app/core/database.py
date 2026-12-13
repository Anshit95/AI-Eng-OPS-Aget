from pathlib import Path
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker
from backend.app.core.config import settings

connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
    if settings.DATABASE_URL.startswith("sqlite:///"):
        raw_db_path = settings.DATABASE_URL.replace("sqlite:///", "", 1).split("?")[0]
        if raw_db_path and raw_db_path != ":memory:":
            Path(raw_db_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def ensure_schema_columns():
    """Safely add new columns to existing tables without destructive resets."""
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    alterations = {
        "users": [
            ("failed_login_attempts", "INTEGER DEFAULT 0 NOT NULL"),
            ("locked_until", "DATETIME"),
        ],
        "audit_logs": [
            ("prev_hash", "VARCHAR(64)"),
            ("hash", "VARCHAR(64)"),
        ],
        "system_operational_state": [
            ("workspace_plan", "VARCHAR(32) DEFAULT 'business' NOT NULL"),
        ],
        "services": [
            ("fault_state_json", "TEXT")
        ],
        "investigations": [
            ("execution_mode", "VARCHAR(50) DEFAULT 'DETERMINISTIC_FALLBACK' NOT NULL"),
            ("abstained", "BOOLEAN DEFAULT 0 NOT NULL"),
            ("abstention_reason", "TEXT"),
            ("impact_statement", "TEXT"),
            ("critic_verdict_json", "TEXT"),
            ("agent_traces_json", "TEXT"),
            ("unsupported_claim_rate", "FLOAT DEFAULT 0.0"),
            ("needs_human_review", "BOOLEAN DEFAULT 0 NOT NULL"),
            ("redaction_summary_json", "TEXT"),
            ("cost_usd", "FLOAT DEFAULT 0.0"),
            ("latency_ms", "INTEGER DEFAULT 0")
        ]
    }
    with engine.begin() as conn:
        for table, cols in alterations.items():
            if table not in table_names:
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_def in cols:
                if col_name not in existing:
                    # PostgreSQL uses FALSE for boolean default
                    pg_def = col_def.replace("DEFAULT 0", "DEFAULT FALSE") if not settings.DATABASE_URL.startswith("sqlite") else col_def
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {pg_def}"))
