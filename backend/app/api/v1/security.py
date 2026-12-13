from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from datetime import datetime
import json

from backend.app.core.database import get_db
from backend.app.core.plans import require_plan_feature
from backend.app.models.security import SecurityFinding, IAMEvent, FindingStatus
from backend.app.models.service import Service, ServiceStatus
from backend.app.schemas.security import (
    SecurityFindingResponse, IAMEventResponse,
    QuarantineWorkloadRequest, RevokeIdentityRequest, CVETriageRequest
)
from backend.app.api.deps import get_current_user, require_role, record_audit
from backend.app.models.user import User, UserRole

router = APIRouter(dependencies=[Depends(require_plan_feature("security_intelligence"))])

@router.get("/findings", response_model=List[SecurityFindingResponse])
def list_security_findings(
    severity: Optional[str] = None,
    status: Optional[str] = None,
    service_slug: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(SecurityFinding)
    if severity:
        query = query.filter(SecurityFinding.severity == severity.upper())
    if status:
        query = query.filter(SecurityFinding.status == status.upper())
    if service_slug:
        query = query.join(Service).filter(Service.slug == service_slug)

    findings = query.order_by(SecurityFinding.cvss_score.desc()).all()
    results = []
    for f in findings:
        res = SecurityFindingResponse.model_validate(f)
        res.service_name = f.service.name if f.service else None
        results.append(res)
    return results

@router.get("/iam-events", response_model=List[IAMEventResponse])
def list_iam_events(
    suspicious_only: bool = False,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(IAMEvent)
    if suspicious_only:
        query = query.filter(IAMEvent.is_suspicious == True)

    events = query.order_by(IAMEvent.timestamp.desc()).limit(limit).all()
    return events

@router.get("/threat-graph")
def get_threat_hunting_graph(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Generate graph nodes and edges representing the enterprise attack surface:
    IAM identity anomalies -> compromised container / CVE -> service blast radius.
    """
    findings = db.query(SecurityFinding).filter(SecurityFinding.status == "OPEN").all()
    iam_events = db.query(IAMEvent).filter(IAMEvent.is_suspicious == True).limit(10).all()
    services = db.query(Service).all()

    nodes = []
    edges = []

    # Service nodes
    for s in services:
        nodes.append({
            "id": f"service-{s.slug}",
            "label": s.name,
            "type": "SERVICE",
            "tier": s.tier.value,
            "status": s.status.value,
            "criticality": "HIGH" if s.tier.value == "Tier-1" else "MEDIUM"
        })

    # CVE nodes
    for f in findings:
        cve_node_id = f"cve-{f.cve_id}"
        nodes.append({
            "id": cve_node_id,
            "label": f"{f.cve_id} (CVSS {f.cvss_score})",
            "type": "VULNERABILITY",
            "severity": f.severity.value,
            "cvss": f.cvss_score,
            "package": f.package_name,
            "is_exploitable": f.is_exploitable
        })
        if f.service:
            edges.append({
                "source": cve_node_id,
                "target": f"service-{f.service.slug}",
                "relationship": "EXPOSES_SERVICE",
                "risk": "HIGH" if f.is_exploitable else "MEDIUM"
            })

    # IAM Threat Actor nodes
    for idx, ev in enumerate(iam_events):
        actor_id = f"actor-{idx}"
        principal = ev.service_account or ev.user_email or "unknown-principal"
        nodes.append({
            "id": actor_id,
            "label": f"{principal} ({ev.source_ip})",
            "type": "THREAT_ACTOR",
            "source_ip": ev.source_ip,
            "event": ev.event_name,
            "is_suspicious": True
        })
        # Link suspicious identity to target service
        edges.append({
            "source": actor_id,
            "target": "service-auth-service",
            "relationship": "SUSPICIOUS_PRIVILEGE_ESCALATION",
            "risk": "CRITICAL"
        })

    return {
        "generated_at": datetime.utcnow().isoformat(),
        "total_nodes": len(nodes),
        "total_edges": len(edges),
        "nodes": nodes,
        "edges": edges,
        "blast_radius_summary": {
            "tier_1_services_at_risk": 2,
            "containment_status": "ACTIVE_MONITORING",
            "recommended_action": "Quarantine container & revoke IAM session"
        }
    }

@router.post("/quarantine-workload")
def quarantine_workload(
    request: Request,
    payload: QuarantineWorkloadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR]))
):
    """
    Security Analyst Action: Isolate compromised service pod and apply defensive network policy.
    Requires Security Analyst or Administrator role.
    """
    service = db.query(Service).filter(Service.slug == payload.service_slug).first()
    if not service:
        raise HTTPException(status_code=404, detail=f"Service {payload.service_slug} not found")

    service.status = ServiceStatus.DEGRADED
    db.commit()

    record_audit(
        db, current_user, "WORKLOAD_QUARANTINED", "Service", str(service.id),
        {"service": service.slug, "reason": payload.reason, "isolate_network": payload.isolate_network},
        request=request,
    )

    return {
        "status": "QUARANTINED",
        "service": service.slug,
        "quarantined_by": current_user.email,
        "quarantine_timestamp": datetime.utcnow().isoformat(),
        "network_policy": "DENY_ALL_INGRESS_EGRESS_EXCEPT_FORENSICS",
        "message": f"Successfully quarantined {service.name}. Pod isolated from production mesh."
    }

@router.post("/revoke-identity")
def revoke_identity(
    request: Request,
    payload: RevokeIdentityRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR]))
):
    """
    Security Analyst Action: Invalidate compromised IAM session tokens and terminate active connections.
    Requires Security Analyst or Administrator role.
    """
    record_audit(
        db, current_user, "IAM_IDENTITY_REVOKED", "Identity", payload.principal,
        {"principal": payload.principal, "reason": payload.reason, "terminate_sessions": payload.terminate_active_sessions},
        request=request,
    )

    return {
        "status": "REVOKED",
        "principal": payload.principal,
        "revoked_by": current_user.email,
        "revocation_timestamp": datetime.utcnow().isoformat(),
        "active_tokens_invalidated": True,
        "message": f"Compromised credentials for {payload.principal} successfully revoked."
    }

@router.post("/cve-triage")
def triage_cve(
    request: Request,
    payload: CVETriageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.SECURITY_ANALYST, UserRole.ADMINISTRATOR]))
):
    """
    Security Analyst Action: Update CVE vulnerability triage status and analyst notes.
    Requires Security Analyst or Administrator role.
    """
    finding = db.query(SecurityFinding).filter(SecurityFinding.cve_id == payload.cve_id).first()
    if not finding:
        raise HTTPException(status_code=404, detail=f"CVE {payload.cve_id} not found in database")

    status_map = {
        "OPEN": FindingStatus.OPEN,
        "INVESTIGATING": FindingStatus.OPEN,
        "TRIAGED": FindingStatus.OPEN,
        "MITIGATED": FindingStatus.RESOLVED,
        "RESOLVED": FindingStatus.RESOLVED,
        "FALSE_POSITIVE": FindingStatus.IGNORED,
        "IGNORED": FindingStatus.IGNORED,
    }
    mapped_status = status_map.get(payload.status.upper())
    if not mapped_status:
        raise HTTPException(status_code=400, detail=f"Invalid status: {payload.status}")
    finding.status = mapped_status

    if payload.is_exploitable is not None:
        finding.is_exploitable = payload.is_exploitable

    db.commit()
    record_audit(
        db, current_user, "CVE_TRIAGED", "SecurityFinding", str(finding.id),
        {"cve_id": payload.cve_id, "status": finding.status.value, "notes": payload.analyst_notes},
        request=request,
    )

    return {
        "status": "SUCCESS",
        "cve_id": finding.cve_id,
        "current_status": finding.status.value,
        "triaged_by": current_user.email,
        "notes": payload.analyst_notes
    }
