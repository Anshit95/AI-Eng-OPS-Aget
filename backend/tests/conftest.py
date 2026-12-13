"""
conftest.py – Ensures the database is seeded before any tests run.

The test files create a module-level ``client = TestClient(app)`` which triggers
the FastAPI lifespan (creates tables, runs ensure_schema_columns).  However the
lifespan does NOT seed simulator data (users / services / incidents).

This conftest seeds the database **at import time** (before any test module is
collected) so that the module-level TestClient can immediately find data.
"""
import os
from pathlib import Path

# Provide an explicit test-fixture password for dev seeding (never hardcoded in app source)
os.environ.setdefault("DEMO_USER_PASSWORD", "NexaTech2026!Secure")

# ---------------------------------------------------------------------------
# Step 1: Remove any stale DB so we start from a known-clean state.
# ---------------------------------------------------------------------------
_root = Path(__file__).resolve().parents[2]
for _candidate in [
    _root / "backend" / "data" / "ops_agent.db",
    _root / "backend" / "data" / "ops_agent.db-shm",
    _root / "backend" / "data" / "ops_agent.db-wal",
    _root / "data" / "ops_agent.db",
    _root / "data" / "ops_agent.db-shm",
    _root / "data" / "ops_agent.db-wal",
]:
    if _candidate.exists():
        try:
            _candidate.unlink()
        except OSError:
            pass  # DB locked by another process — schema reset below will clean tables

# ---------------------------------------------------------------------------
# Step 2: Bootstrap schema + seed BEFORE test modules are imported.
# ---------------------------------------------------------------------------
from backend.app.core.database import Base, engine, ensure_schema_columns  # noqa: E402
import backend.app.models  # noqa: E402  registers all ORM models in Base.metadata

from backend.app.simulator.seed import seed_database  # noqa: E402
from backend.app.core.database import SessionLocal  # noqa: E402
from backend.app.core.plans import set_workspace_plan  # noqa: E402
seed_database(reset=True, seed=42)
ensure_schema_columns()
_db = SessionLocal()
try:
    set_workspace_plan(_db, "business", updated_by="conftest")
finally:
    _db.close()

