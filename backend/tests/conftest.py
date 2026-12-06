"""
conftest.py – Ensures the database is seeded before any tests run.

The test files create a module-level ``client = TestClient(app)`` which triggers
the FastAPI lifespan (creates tables, runs ensure_schema_columns).  However the
lifespan does NOT seed simulator data (users / services / incidents).

This conftest seeds the database **at import time** (before any test module is
collected) so that the module-level TestClient can immediately find data.
"""
from pathlib import Path

# ---------------------------------------------------------------------------
# Step 1: Remove any stale DB so we start from a known-clean state.
# ---------------------------------------------------------------------------
_root = Path(__file__).resolve().parents[2]
for _candidate in [
    _root / "backend" / "data" / "ops_agent.db",
    _root / "data" / "ops_agent.db",
]:
    if _candidate.exists():
        try:
            _candidate.unlink()
        except OSError:
            pass  # DB locked by another process — schema migrations will handle it

# ---------------------------------------------------------------------------
# Step 2: Bootstrap schema + seed BEFORE test modules are imported.
# ---------------------------------------------------------------------------
from backend.app.core.database import Base, engine, ensure_schema_columns  # noqa: E402
import backend.app.models  # noqa: E402  registers all ORM models in Base.metadata

Base.metadata.create_all(bind=engine)
ensure_schema_columns()

from backend.app.simulator.seed import seed_database  # noqa: E402
seed_database(reset=False, seed=42)

