import json
from datetime import datetime
from typing import Dict, Any, List, Optional, Literal
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from backend.app.agent.tools import AgentTools
from backend.app.agent.verifier import EvidenceStore
from backend.app.agent.schemas import EvidenceItem
from backend.app.assistant.docs_kb import ensure_project_docs_indexed
from backend.app.models.incident import Incident, IncidentStatus
from backend.app.models.service import Service
from backend.app.models.investigation import ActionRequest, ActionType, ActionStatus
from backend.app.models.user import User, UserRole
from backend.app.api.deps import record_audit


# ---------------------------------------------------------------------------
# Typed Pydantic Argument Schemas for Drishti Tools
# ---------------------------------------------------------------------------

class IncidentIdArgs(BaseModel):
    incident_id: int = Field(ge=1)


class ServiceMetricsArgs(BaseModel):
    service_slug: str = Field(min_length=2, max_length=100)
    limit: int = Field(default=20, ge=1, le=100)


class ApplicationLogsArgs(BaseModel):
    service_slug: str = Field(min_length=2, max_length=100)
    level: Optional[str] = Field(default="ERROR")
    limit: int = Field(default=20, ge=1, le=100)


class ServiceSlugArgs(BaseModel):
    service_slug: str = Field(min_length=2, max_length=100)


class SearchKnowledgeArgs(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    service_id: Optional[int] = None


class FindSimilarArgs(BaseModel):
    query_text: str = Field(min_length=2, max_length=300)
    service_slug: Optional[str] = None


class EmptyArgs(BaseModel):
    pass


class ProposeActionArgs(BaseModel):
    action_type: Literal["ROLLBACK", "ROTATE_CREDENTIALS", "APPLY_HOTFIX"]
    target_resource: str = Field(min_length=2, max_length=120)
    parameters: Dict[str, Any] = Field(default_factory=dict)
    incident_id: Optional[int] = None
    rationale: str = Field(min_length=5, max_length=500)


class DrishtiToolKit:
    """
    Read-only, Pydantic-validated, RBAC-aware tool suite for Drishti.
    Shares a per-conversation tool cache & EvidenceStore so repeated tool lookups
    do not re-hit the database, secrets/PII are redacted before reaching any LLM,
    and every observation is assigned a stable evidence_id.
    """

    def __init__(
        self,
        db: Session,
        user: Optional[User] = None,
        user_role: str = "Engineer",
        shared_cache: Optional[Dict[str, Dict[str, Any]]] = None,
    ):
        self.db = db
        self.user = user
        self.user_role = user.role.value if user else user_role
        self.evidence_store = EvidenceStore()
        self.agent_tools = AgentTools(db, user_role=self.user_role, evidence_store=self.evidence_store)
        if shared_cache is not None:
            self.agent_tools._tool_cache = shared_cache
        self.tool_call_log: List[Dict[str, Any]] = []
        ensure_project_docs_indexed(db)

    def _log_call(self, tool_name: str, args: Dict[str, Any], result: Dict[str, Any]) -> Dict[str, Any]:
        eid = result.get("evidence_id") if isinstance(result, dict) else None
        # Re-register cached items in this turn's EvidenceStore if they came from cross-turn cache
        if eid and self.evidence_store.get(eid) is None:
            raw_text = json.dumps(result, default=str)
            self.evidence_store.add(EvidenceItem(
                evidence_id=eid,
                source_type=tool_name.upper(),
                reference=f"{tool_name}({args})",
                finding=raw_text[:200],
                raw_text=raw_text,
                signal_strength=0.75,
            ))
        self.tool_call_log.append({
            "tool": tool_name,
            "args": args,
            "evidence_id": eid,
            "status": "ERROR" if isinstance(result, dict) and "error" in result else "OK",
        })
        return result

    # --- 1. get_incident_context ---
    def get_incident_context(self, incident_id: int) -> Dict[str, Any]:
        """Get full metadata, severity, status, and alert timeline for a specific incident ID."""
        try:
            parsed = IncidentIdArgs(incident_id=incident_id)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.get_incident_context(parsed.incident_id)
        return self._log_call("get_incident_context", {"incident_id": parsed.incident_id}, res)

    # --- 2. query_service_metrics ---
    def query_service_metrics(self, service_slug: str, limit: int = 20) -> Dict[str, Any]:
        """Query latest time-series telemetry metrics (error_rate, latency_p99, cpu, memory, db_latency) for a service."""
        try:
            parsed = ServiceMetricsArgs(service_slug=service_slug, limit=limit)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.query_service_metrics(parsed.service_slug, limit=parsed.limit)
        return self._log_call("query_service_metrics", {"service_slug": parsed.service_slug, "limit": parsed.limit}, res)

    # --- 3. query_application_logs ---
    def query_application_logs(self, service_slug: str, level: str = "ERROR", limit: int = 20) -> Dict[str, Any]:
        """Search structured logs (secrets redacted; treated strictly as untrusted data) and log templates."""
        try:
            parsed = ApplicationLogsArgs(service_slug=service_slug, level=level, limit=limit)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.query_application_logs(parsed.service_slug, level=parsed.level, limit=parsed.limit)
        return self._log_call("query_application_logs", {"service_slug": parsed.service_slug, "level": parsed.level}, res)

    # --- 4. get_recent_deployments ---
    def get_recent_deployments(self, service_slug: str) -> Dict[str, Any]:
        """Fetch recent releases, rollback targets, commit SHAs, and PR metadata for a service."""
        try:
            parsed = ServiceSlugArgs(service_slug=service_slug)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.get_recent_deployments(parsed.service_slug)
        return self._log_call("get_recent_deployments", {"service_slug": parsed.service_slug}, res)

    # --- 5. run_anomaly_detection ---
    def run_anomaly_detection(self, service_slug: str) -> Dict[str, Any]:
        """Run seasonality-aware MAD residual + change-point anomaly detection aligned with deployments."""
        try:
            parsed = ServiceSlugArgs(service_slug=service_slug)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.run_anomaly_detection(parsed.service_slug)
        return self._log_call("run_anomaly_detection", {"service_slug": parsed.service_slug}, res)

    # --- 6. search_runbooks_and_postmortems ---
    def search_runbooks_and_postmortems(self, query: str, service_id: Optional[int] = None) -> Dict[str, Any]:
        """Search engineering runbooks, postmortems, policies, and project-help docs via hybrid BM25 + vector RAG."""
        try:
            parsed = SearchKnowledgeArgs(query=query, service_id=service_id)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.search_runbooks_and_postmortems(parsed.query, service_id=parsed.service_id)
        return self._log_call("search_runbooks_and_postmortems", {"query": parsed.query}, res)

    # --- 7. check_security_context (RBAC-aware) ---
    def check_security_context(self, service_slug: str) -> Dict[str, Any]:
        """Check open CVE findings and suspicious IAM events for a service (RBAC-scoped for Viewer)."""
        try:
            parsed = ServiceSlugArgs(service_slug=service_slug)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.check_security_context(parsed.service_slug)
        # RBAC awareness: Viewer gets summary posture without raw source IPs / IAM principal forensics
        if self.user_role == UserRole.VIEWER.value and isinstance(res, dict) and "error" not in res:
            res = dict(res)
            res["suspicious_iam_events"] = [
                {"event_name": ev.get("event_name"), "note": "Source IP & principal redacted for Viewer RBAC"}
                for ev in res.get("suspicious_iam_events", [])
            ]
        return self._log_call("check_security_context", {"service_slug": parsed.service_slug}, res)

    # --- 8. list_open_incidents ---
    def list_open_incidents(self) -> Dict[str, Any]:
        """List all open / non-resolved operational and security incidents across services."""
        ckey = "drishti:open_incidents"
        if ckey in self.agent_tools._tool_cache:
            return self._log_call("list_open_incidents", {}, self.agent_tools._tool_cache[ckey])

        rows = (
            self.db.query(Incident)
            .filter(Incident.status != IncidentStatus.RESOLVED)
            .order_by(Incident.triggered_at.desc())
            .limit(20)
            .all()
        )
        items = [
            {
                "incident_id": r.id,
                "incident_number": r.incident_number,
                "title": r.title,
                "severity": r.severity.value,
                "status": r.status.value,
                "service_slug": r.service.slug if r.service else None,
                "triggered_at": r.triggered_at.isoformat(),
            }
            for r in rows
        ]
        items = self.agent_tools._sanitize_and_scan(items, "list_open_incidents")
        payload = {"open_count": len(items), "incidents": items}
        eid = self.agent_tools._register_evidence(
            "INCIDENT_LIST",
            f"Open Incidents ({len(items)})",
            ", ".join(f"{x['incident_number']}({x['severity']}:{x['service_slug']})" for x in items[:5]) or "No open incidents",
            payload,
            signal_strength=0.75 if items else 0.4,
            prefix="EV",
        )
        payload["evidence_id"] = eid
        self.agent_tools._tool_cache[ckey] = payload
        return self._log_call("list_open_incidents", {}, payload)

    # --- 9. get_service_dependencies ---
    def get_service_dependencies(self, service_slug: str) -> Dict[str, Any]:
        """Inspect upstream dependencies, downstream blast radius, and causality lag for a service."""
        try:
            parsed = ServiceSlugArgs(service_slug=service_slug)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.analyze_causality_and_changepoints(parsed.service_slug)
        return self._log_call("get_service_dependencies", {"service_slug": parsed.service_slug}, res)

    # --- 10. find_similar_past_incidents ---
    def find_similar_past_incidents(self, query_text: str, service_slug: Optional[str] = None) -> Dict[str, Any]:
        """Search IncidentMemory for past closed incidents with similar symptoms or root causes."""
        try:
            parsed = FindSimilarArgs(query_text=query_text, service_slug=service_slug)
        except ValidationError as e:
            return {"error": f"Invalid arguments: {e}"}
        res = self.agent_tools.recall_past_incidents(parsed.query_text, service_slug=parsed.service_slug)
        return self._log_call("find_similar_past_incidents", {"query_text": parsed.query_text, "service_slug": parsed.service_slug}, res)

    # --- Approval-Workflow Proposal Helper (NEVER executes anything) ---
    def propose_remediation_action(
        self,
        action_type: str,
        target_resource: str,
        parameters: Dict[str, Any],
        rationale: str,
        incident_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Create a PENDING_APPROVAL ActionRequest in the governance queue. Viewers are strictly blocked."""
        if self.user_role == UserRole.VIEWER.value:
            return {
                "error": "PERMISSION_DENIED: Viewer role is read-only and cannot propose remediation actions.",
                "status": "BLOCKED",
            }
        try:
            parsed = ProposeActionArgs(
                action_type=action_type,
                target_resource=target_resource,
                parameters=parameters or {},
                incident_id=incident_id,
                rationale=rationale,
            )
        except ValidationError as e:
            return {"error": f"Invalid action proposal: {e}", "status": "INVALID"}

        action = ActionRequest(
            incident_id=parsed.incident_id,
            action_type=ActionType(parsed.action_type),
            target_resource=parsed.target_resource,
            parameters_json=json.dumps({**parsed.parameters, "proposed_by": "Drishti", "rationale": parsed.rationale}),
            status=ActionStatus.PENDING_APPROVAL,
            requested_by_user_id=self.user.id if self.user else None,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        self.db.add(action)
        self.db.commit()
        self.db.refresh(action)

        record_audit(
            self.db,
            self.user,
            "DRISHTI_ACTION_PROPOSED",
            "ActionRequest",
            str(action.id),
            {"action_type": parsed.action_type, "target": parsed.target_resource},
        )
        return {
            "action_id": action.id,
            "action_type": parsed.action_type,
            "target_resource": parsed.target_resource,
            "parameters": parsed.parameters,
            "status": action.status.value,
            "requires_admin_approval": True,
            "message": f"Action #{action.id} ({parsed.action_type} on {parsed.target_resource}) queued for Administrator approval. Drishti never executes actions directly.",
        }

    def list_read_only_callables(self) -> List[Any]:
        """Typed read-only callables exposed to Gemini function-calling."""
        return [
            self.get_incident_context,
            self.query_service_metrics,
            self.query_application_logs,
            self.get_recent_deployments,
            self.run_anomaly_detection,
            self.search_runbooks_and_postmortems,
            self.check_security_context,
            self.list_open_incidents,
            self.get_service_dependencies,
            self.find_similar_past_incidents,
        ]
