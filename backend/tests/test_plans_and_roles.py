"""
Phase 4 & 5 Tests: All 4 roles across all 3 plans, plan limits, demo reset, integrations & value report.
"""
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.core.plans import set_workspace_plan, check_investigation_limit
from backend.app.core.rate_limit import auth_rate_limiter
from backend.app.models.investigation import Investigation, InvestigationStatus
from backend.app.models.user import User

client = TestClient(app)

ROLE_EMAILS = {
    "Administrator": "admin@nexatech.internal",
    "Engineer": "lead.engineer@nexatech.internal",
    "Security Analyst": "sec.analyst@nexatech.internal",
    "Viewer": "ops.viewer@nexatech.internal",
}


def _login_headers(email: str) -> dict:
    auth_rate_limiter.requests.clear()
    res = client.post(
        "/api/v1/auth/login/json",
        json={"email": email, "password": "NexaTech2026!Secure"},
    )
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _set_plan(plan_id: str):
    db = SessionLocal()
    try:
        set_workspace_plan(db, plan_id, updated_by="test_plans_and_roles")
    finally:
        db.close()


@pytest.mark.parametrize("plan", ["starter", "pro", "business"])
@pytest.mark.parametrize("role", ["Administrator", "Engineer", "Security Analyst", "Viewer"])
def test_all_4_roles_across_all_3_plans(plan, role):
    """Verify plan feature gates + RBAC role permissions hold independently for all 12 combinations."""
    _set_plan(plan)
    try:
        headers = _login_headers(ROLE_EMAILS[role])

        # 1. Starter features: dashboard & incidents always allowed for all 4 roles
        assert client.get("/api/v1/dashboard/overview", headers=headers).status_code == 200
        assert client.get("/api/v1/incidents/", headers=headers).status_code == 200

        # 2. Pro feature: deployments list
        res_dep = client.get("/api/v1/deployments/", headers=headers)
        if plan == "starter":
            assert res_dep.status_code == 403
        else:
            assert res_dep.status_code == 200

        # 3. Pro feature + RBAC: propose action (Viewer blocked by RBAC on Pro/Business; Starter blocked by plan)
        res_act = client.post(
            "/api/v1/actions/",
            headers=headers,
            json={"action_type": "RESTART_SERVICE", "target_resource": "payments-service", "parameters": {}},
        )
        if plan == "starter":
            assert res_act.status_code == 403
        elif role == "Viewer":
            assert res_act.status_code == 403
        else:
            assert res_act.status_code == 200

        # 4. Business feature: security findings (all roles can read when on Business; blocked on Starter/Pro)
        res_sec = client.get("/api/v1/security/findings", headers=headers)
        if plan in ("starter", "pro"):
            assert res_sec.status_code == 403
        else:
            assert res_sec.status_code == 200

        # 5. Business feature + RBAC: audit-stream (Business only + non-Viewer only)
        res_audit = client.get("/api/v1/actions/audit-stream", headers=headers)
        if plan in ("starter", "pro") or role == "Viewer":
            assert res_audit.status_code == 403
        else:
            assert res_audit.status_code == 200
    finally:
        _set_plan("business")


def test_plan_limits_users_and_investigations_and_demo_switcher():
    """Test user quota, investigation quota, plan switching without data loss, and demo reset."""
    admin_h = _login_headers(ROLE_EMAILS["Administrator"])
    eng_h = _login_headers(ROLE_EMAILS["Engineer"])

    # Pricing endpoint is public
    res_pricing = client.get("/api/v1/plan/pricing")
    assert res_pricing.status_code == 200
    assert [p["id"] for p in res_pricing.json()["plans"]] == ["starter", "pro", "business"]

    # Non-admin cannot switch plan
    assert client.post("/api/v1/plan/switch", headers=eng_h, json={"plan": "starter"}).status_code == 403

    # Switch to Starter: user limit is 3 (4 demo users exist >= 3) -> creating a user is blocked (403)
    res_sw = client.post("/api/v1/plan/switch", headers=admin_h, json={"plan": "starter"})
    assert res_sw.status_code == 200
    assert res_sw.json()["plan"] == "starter"

    res_create_blocked = client.post(
        "/api/v1/auth/users",
        headers=admin_h,
        json={
            "email": "extra.starter@nexatech.internal",
            "full_name": "Extra User",
            "password": "ValidPassword123!",
            "role": "Viewer",
        },
    )
    assert res_create_blocked.status_code == 403

    # Switching plans does NOT delete data or lock out the 4 demo accounts
    for role_email in ROLE_EMAILS.values():
        _login_headers(role_email)

    # Switch to Business: unlimited users -> creating user succeeds (201)
    assert client.post("/api/v1/plan/switch", headers=admin_h, json={"plan": "business"}).status_code == 200
    res_create_ok = client.post(
        "/api/v1/auth/users",
        headers=admin_h,
        json={
            "email": "extra.business@nexatech.internal",
            "full_name": "Business User",
            "password": "ValidPassword123!",
            "role": "Viewer",
        },
    )
    assert res_create_ok.status_code == 201

    # Clean up extra user
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.email == "extra.business@nexatech.internal").first()
        if u:
            db.delete(u)
            db.commit()
    finally:
        db.close()

    # Test monthly AI investigation limit on Starter (limit=20)
    db = SessionLocal()
    created_ids = []
    try:
        set_workspace_plan(db, "starter", updated_by="test")
        for i in range(20):
            inv = Investigation(
                incident_id=1,
                status=InvestigationStatus.COMPLETED,
                summary=f"Quota test {i}",
                confidence_score=0.5,
            )
            db.add(inv)
            db.flush()
            created_ids.append(inv.id)
        db.commit()

        from fastapi import HTTPException
        with pytest.raises(HTTPException) as exc:
            check_investigation_limit(db)
        assert exc.value.status_code == 403
    finally:
        for iid in created_ids:
            row = db.query(Investigation).filter(Investigation.id == iid).first()
            if row:
                db.delete(row)
        set_workspace_plan(db, "business", updated_by="test")
        db.commit()
        db.close()

    # Demo reset endpoint requires DEMO_MODE=True
    orig_demo = settings.DEMO_MODE
    try:
        settings.DEMO_MODE = False
        assert client.post("/api/v1/plan/reset-demo", headers=admin_h).status_code == 403
        settings.DEMO_MODE = True
        res_reset = client.post("/api/v1/plan/reset-demo", headers=admin_h)
        assert res_reset.status_code == 200
        assert res_reset.json()["status"] == "RESET_COMPLETE"
    finally:
        settings.DEMO_MODE = orig_demo


def test_integrations_and_value_report_endpoints():
    """Verify /health/integrations and /dashboard/value-report return honest status and timestamps."""
    headers = _login_headers(ROLE_EMAILS["Viewer"])

    res_int = client.get("/api/v1/health/integrations", headers=headers)
    assert res_int.status_code == 200
    items = {i["id"]: i["status"] for i in res_int.json()["integrations"]}
    assert items["database"] == "connected"
    assert items["pagerduty"] == "planned"
    assert items["gemini"] in ("connected", "not configured")

    res_val = client.get("/api/v1/dashboard/value-report", headers=headers)
    assert res_val.status_code == 200
    body = res_val.json()
    assert body["is_simulated"] is True
    assert body["data_source"] == "simulator"
    assert body["total_incidents"] >= 2
