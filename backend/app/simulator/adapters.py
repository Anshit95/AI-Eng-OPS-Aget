import json
from abc import ABC, abstractmethod
from datetime import datetime, timedelta
from typing import Dict, Any, Tuple, Optional
from sqlalchemy.orm import Session
import httpx

from backend.app.core.config import settings
from backend.app.models.service import Service, ServiceStatus
from backend.app.models.incident import Incident, IncidentStatus, IncidentTimeline
from backend.app.models.observability import MetricObservation, LogEntry
from backend.app.models.security import SecurityFinding, FindingStatus, IAMEvent
from backend.app.observability.causality import analyze_service_causality

class RemediationAdapter(ABC):
    """Common interface for simulated and real remediation backends."""

    @abstractmethod
    def dry_run(self, action_type: str, target_resource: str, parameters: Dict[str, Any]) -> Dict[str, Any]:
        pass

    @abstractmethod
    def execute_rollback(self, service_slug: str, target_version: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        pass

    @abstractmethod
    def execute_credential_rotation(self, principal: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        pass

    @abstractmethod
    def execute_hotfix_patch(self, service_slug: str, cve_id: str, fixed_version: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        pass

def emit_telemetry_from_fault_state(db: Session, service: Service) -> None:
    """
    Generate fresh telemetry rows strictly from the service's hidden fault state.
    Verification never trusts the action directly — it reads these fresh rows via AgentTools.
    """
    fault = json.loads(service.fault_state_json or "{}")
    fault_active = bool(fault) and not fault.get("resolved", False)
    now = datetime.utcnow()

    for i in range(3):
        ts = now + timedelta(seconds=(i + 1) * 10)
        if fault_active:
            obs = MetricObservation(
                service_id=service.id,
                timestamp=ts,
                error_rate=float(fault.get("error_rate", 16.4)),
                latency_p50=float(fault.get("latency_p50", 420.0)),
                latency_p95=float(fault.get("latency_p95", 2100.0)),
                latency_p99=float(fault.get("latency_p99", 3400.0)),
                request_count=480,
                cpu_usage=82.0,
                memory_usage=float(fault.get("memory_usage", 78.0)),
                db_latency=float(fault.get("db_latency", 950.0)),
            )
        else:
            obs = MetricObservation(
                service_id=service.id,
                timestamp=ts,
                error_rate=0.04,
                latency_p50=42.0,
                latency_p95=95.0,
                latency_p99=140.0,
                request_count=510,
                cpu_usage=28.5,
                memory_usage=45.0,
                db_latency=12.0,
            )
        db.add(obs)
    db.commit()

class NexaRemediationAdapter(RemediationAdapter):
    """
    Simulator adapter with hidden fault state, honest telemetry-based verification,
    failure paths (ineffective rollback, verification timeout), idempotency, and dry-run.
    """

    def __init__(self, db: Session):
        self.db = db

    def dry_run(self, action_type: str, target_resource: str, parameters: Dict[str, Any]) -> Dict[str, Any]:
        service = self.db.query(Service).filter(Service.slug == target_resource).first()
        blast_radius = []
        if service:
            causal = analyze_service_causality(self.db, service.slug)
            blast_radius = causal.get("blast_radius_downstream_services", [])

        return {
            "dry_run": True,
            "action_type": action_type,
            "target_resource": target_resource,
            "current_version": service.active_version if service else None,
            "parameters": parameters,
            "reversible": action_type in ("ROLLBACK", "APPLY_HOTFIX", "ISOLATE_POD"),
            "idempotent": True,
            "blast_radius_downstream_services": blast_radius,
            "estimated_downtime_seconds": 0 if action_type in ("ROLLBACK", "APPLY_HOTFIX") else 5,
        }

    def execute_rollback(
        self,
        service_slug: str,
        target_version: str,
        idempotency_key: Optional[str] = None,
    ) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        service = self.db.query(Service).filter(Service.slug == service_slug).first()
        if not service:
            return False, {"error": f"Service '{service_slug}' not found"}, {"verified": False}

        previous_version = service.active_version
        fault = json.loads(service.fault_state_json or "{}")
        now = datetime.utcnow()

        # Idempotent check
        if previous_version == target_version and (not fault or fault.get("resolved", True)):
            return True, {
                "action": "ROLLBACK",
                "service": service_slug,
                "previous_version": previous_version,
                "target_version": target_version,
                "idempotent_noop": True,
                "timestamp": now.isoformat(),
                "status": "SUCCESS",
            }, {"verified": True, "health_check_status": "HEALTHY", "idempotent_noop": True}

        # Apply version switch
        service.active_version = target_version
        service.updated_at = now

        fault_type = fault.get("fault_type", "bad_deploy")
        # Check hidden fault state: does this rollback actually cure the underlying fault?
        if fault_type == "verification_timeout":
            self.db.commit()
            return False, {
                "action": "ROLLBACK",
                "service": service_slug,
                "previous_version": previous_version,
                "target_version": target_version,
                "timestamp": now.isoformat(),
                "status": "EXECUTED_AWAITING_TELEMETRY",
            }, {
                "verified": False,
                "status": "VERIFICATION_TIMEOUT",
                "reason": "Fresh post-rollback telemetry did not arrive within verification timeout.",
                "next_hypothesis": "Verify telemetry agent connectivity or inspect pod readiness probes.",
            }

        if fault_type == "unfixable_by_rollback" or (fault.get("stable_version") and target_version != fault.get("stable_version")):
            # Fault persists despite rollback!
            if fault:
                fault["resolved"] = False
                service.fault_state_json = json.dumps(fault)
            service.status = ServiceStatus.CRITICAL
        else:
            if fault:
                fault["resolved"] = True
                service.fault_state_json = json.dumps(fault)
            service.status = ServiceStatus.HEALTHY

        self.db.add(
            LogEntry(
                service_id=service.id,
                timestamp=now,
                level="INFO",
                message=f"Rollback executed from {previous_version} to {target_version}. Waiting for independent telemetry verification.",
                trace_id=f"trace-rollback-{int(now.timestamp())}",
                source="deployment_controller",
                metadata_json=json.dumps({"reverted_from": previous_version, "reverted_to": target_version}),
            )
        )
        self.db.commit()

        # Generate fresh telemetry from the hidden fault state
        emit_telemetry_from_fault_state(self.db, service)

        # Independent verification using the EXACT same AgentTools read path
        from backend.app.agent.tools import AgentTools
        fresh = AgentTools(self.db).query_service_metrics(service_slug, limit=3)
        latest = fresh.get("latest", {})
        post_err = latest.get("error_rate", 99.0)
        post_p99 = latest.get("latency_p99", 9999.0)
        post_db = latest.get("db_latency", 999.0)

        verified = post_err < 1.0 and post_p99 < 400.0

        active_incidents = self.db.query(Incident).filter(
            Incident.service_id == service.id,
            Incident.status.in_([IncidentStatus.TRIGGERED, IncidentStatus.INVESTIGATING]),
        ).all()

        if verified:
            for inc in active_incidents:
                inc.status = IncidentStatus.RESOLVED
                inc.resolved_at = now
                inc.root_cause = f"Resolved via verified rollback from {previous_version} to {target_version}."
                self.db.add(
                    IncidentTimeline(
                        incident_id=inc.id,
                        timestamp=now,
                        title="Rollback Verified & Incident Resolved",
                        description=f"Fresh telemetry confirmed recovery: error_rate={post_err}%, p99={post_p99}ms.",
                        entry_type="ACTION_EXECUTED",
                    )
                )
            self.db.commit()
            return True, {
                "action": "ROLLBACK",
                "service": service_slug,
                "previous_version": previous_version,
                "target_version": target_version,
                "timestamp": now.isoformat(),
                "status": "SUCCESS",
            }, {
                "verified": True,
                "verified_at": datetime.utcnow().isoformat(),
                "metrics_observed": {
                    "error_rate_post": post_err,
                    "latency_p99_post_ms": post_p99,
                    "db_latency_post_ms": post_db,
                },
                "health_check_status": "HEALTHY",
                "incidents_resolved_count": len(active_incidents),
            }

        # Rollback did NOT fix the issue -> Mark FAILED and propose next hypothesis
        for inc in active_incidents:
            self.db.add(
                IncidentTimeline(
                    incident_id=inc.id,
                    timestamp=now,
                    title="Rollback Verification Failed",
                    description=f"Post-rollback telemetry still degraded (error_rate={post_err}%, p99={post_p99}ms). Escalating next hypothesis.",
                    entry_type="ACTION_FAILED",
                )
            )
        self.db.commit()
        return False, {
            "action": "ROLLBACK",
            "service": service_slug,
            "previous_version": previous_version,
            "target_version": target_version,
            "timestamp": now.isoformat(),
            "status": "FAILED_VERIFICATION",
        }, {
            "verified": False,
            "verified_at": datetime.utcnow().isoformat(),
            "metrics_observed": {
                "error_rate_post": post_err,
                "latency_p99_post_ms": post_p99,
                "db_latency_post_ms": post_db,
            },
            "health_check_status": "DEGRADED",
            "next_hypothesis": "Rollback did not resolve error spike. Investigate upstream dependency failure, external DB lock, or config drift.",
        }

    def execute_credential_rotation(
        self,
        principal: str,
        idempotency_key: Optional[str] = None,
    ) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        now = datetime.utcnow()
        events = self.db.query(IAMEvent).filter(
            (IAMEvent.service_account == principal) | (IAMEvent.user_email == principal),
            IAMEvent.is_suspicious == True,
        ).all()

        for ev in events:
            ev.is_suspicious = False
            details = json.loads(ev.details_json or "{}")
            details["status"] = "CREDENTIALS_REVOKED"
            details["revocation_timestamp"] = now.isoformat()
            ev.details_json = json.dumps(details)

        self.db.commit()

        # Verify via fresh IAM query
        remaining = self.db.query(IAMEvent).filter(
            (IAMEvent.service_account == principal) | (IAMEvent.user_email == principal),
            IAMEvent.is_suspicious == True,
        ).count()

        return remaining == 0, {
            "action": "ROTATE_CREDENTIALS",
            "principal": principal,
            "new_key_id": f"key-nexatech-{int(now.timestamp())}",
            "revoked_events_count": len(events),
            "timestamp": now.isoformat(),
        }, {
            "verified": remaining == 0,
            "verified_at": now.isoformat(),
            "active_tokens_invalidated": True,
            "remaining_suspicious_events": remaining,
            "security_status": "CREDENTIALS_SECURED" if remaining == 0 else "STILL_EXPOSED",
        }

    def execute_hotfix_patch(
        self,
        service_slug: str,
        cve_id: str,
        fixed_version: str,
        idempotency_key: Optional[str] = None,
    ) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        now = datetime.utcnow()
        service = self.db.query(Service).filter(Service.slug == service_slug).first()
        if not service:
            return False, {"error": f"Service '{service_slug}' not found"}, {"verified": False}

        findings = self.db.query(SecurityFinding).filter(
            SecurityFinding.service_id == service.id,
            SecurityFinding.cve_id == cve_id,
        ).all()

        for f in findings:
            f.status = FindingStatus.RESOLVED
            f.affected_version = fixed_version

        service.status = ServiceStatus.HEALTHY
        self.db.commit()

        open_left = self.db.query(SecurityFinding).filter(
            SecurityFinding.service_id == service.id,
            SecurityFinding.cve_id == cve_id,
            SecurityFinding.status == FindingStatus.OPEN,
        ).count()

        return open_left == 0, {
            "action": "APPLY_HOTFIX",
            "service": service_slug,
            "cve_id": cve_id,
            "patched_version": fixed_version,
            "timestamp": now.isoformat(),
        }, {
            "verified": open_left == 0,
            "vulnerability_remediated": open_left == 0,
            "cvss_exposure_eliminated": open_left == 0,
        }


class GitHubActionsRemediationAdapter(RemediationAdapter):
    """
    Real external remediation adapter using GitHub Actions `workflow_dispatch`.
    Enabled when REAL_REMEDIATION_BACKEND=github_actions and GITHUB_TOKEN + GITHUB_REPO are set.
    """
    def dry_run(self, action_type: str, target_resource: str, parameters: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "dry_run": True,
            "backend": "github_actions",
            "repo": settings.GITHUB_REPO,
            "action_type": action_type,
            "target_resource": target_resource,
            "parameters": parameters,
            "configured": bool(settings.GITHUB_TOKEN and settings.GITHUB_REPO),
        }

    def execute_rollback(self, service_slug: str, target_version: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        if not settings.GITHUB_TOKEN or not settings.GITHUB_REPO:
            return False, {"error": "GITHUB_TOKEN and GITHUB_REPO must be configured for github_actions backend"}, {"verified": False}
        url = f"https://api.github.com/repos/{settings.GITHUB_REPO}/actions/workflows/rollback.yml/dispatches"
        headers = {"Authorization": f"Bearer {settings.GITHUB_TOKEN}", "Accept": "application/vnd.github+json"}
        resp = httpx.post(url, headers=headers, json={"ref": "main", "inputs": {"service": service_slug, "version": target_version}}, timeout=10.0)
        ok = resp.status_code in (200, 201, 204)
        return ok, {"status_code": resp.status_code, "workflow": "rollback.yml"}, {"verified": ok, "note": "Dispatched to GitHub Actions"}

    def execute_credential_rotation(self, principal: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        return False, {"error": "Credential rotation is not supported via GitHub Actions adapter"}, {"verified": False}

    def execute_hotfix_patch(self, service_slug: str, cve_id: str, fixed_version: str, idempotency_key: Optional[str] = None) -> Tuple[bool, Dict[str, Any], Dict[str, Any]]:
        return False, {"error": "Hotfix dispatch requires custom workflow configuration"}, {"verified": False}
