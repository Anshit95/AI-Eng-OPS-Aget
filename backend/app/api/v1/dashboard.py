from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.core.database import get_db
from backend.app.models.service import Service, ServiceStatus, Deployment
from backend.app.models.incident import Incident, IncidentStatus, IncidentSeverity, IncidentTimeline
from backend.app.models.investigation import Investigation, ActionRequest, ActionStatus
from backend.app.models.security import SecurityFinding, FindingStatus, FindingSeverity, IAMEvent
from backend.app.api.deps import get_current_user
from backend.app.models.user import User

router = APIRouter()

@router.get("/overview")
def get_dashboard_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Service stats
    total_services = db.query(Service).count()
    healthy_services = db.query(Service).filter(Service.status == ServiceStatus.HEALTHY).count()
    degraded_services = db.query(Service).filter(Service.status == ServiceStatus.DEGRADED).count()
    critical_services = db.query(Service).filter(Service.status == ServiceStatus.CRITICAL).count()

    # Active Incidents stats
    active_incidents = db.query(Incident).filter(
        Incident.status.in_([IncidentStatus.TRIGGERED, IncidentStatus.INVESTIGATING])
    ).all()
    
    p0_count = sum(1 for i in active_incidents if i.severity == IncidentSeverity.P0)
    p1_count = sum(1 for i in active_incidents if i.severity == IncidentSeverity.P1)
    p2_count = sum(1 for i in active_incidents if i.severity == IncidentSeverity.P2)
    p3_count = sum(1 for i in active_incidents if i.severity == IncidentSeverity.P3)

    # Security stats
    open_vulns = db.query(SecurityFinding).filter(SecurityFinding.status == FindingStatus.OPEN).all()
    critical_vulns = sum(1 for v in open_vulns if v.severity == FindingSeverity.CRITICAL)
    high_vulns = sum(1 for v in open_vulns if v.severity == FindingSeverity.HIGH)
    suspicious_iam = db.query(IAMEvent).filter(IAMEvent.is_suspicious == True).count()

    # Deployments
    recent_deployments = db.query(Deployment).order_by(Deployment.created_at.desc()).limit(5).all()
    avg_risk = db.query(func.avg(Deployment.risk_score)).scalar() or 0.0

    # Service Health Score calculation (true 0 - 100 scale, no artificial floor)
    deductions = (critical_services * 30) + (degraded_services * 15) + (p0_count * 25) + (critical_vulns * 10)
    service_health = max(0.0, min(100.0, 100.0 - deductions))

    # Derive honest operational status from live DB counts
    if p0_count > 0 or critical_services > 0:
        system_status = "Outage"
    elif degraded_services > 0 or len(active_incidents) > 0:
        system_status = "Degraded"
    else:
        system_status = "Healthy"

    # Recent activity
    recent_events = db.query(IncidentTimeline).order_by(IncidentTimeline.timestamp.desc()).limit(8).all()

    return {
        "service_health": round(service_health, 1),
        "health_score": round(service_health, 1),
        "system_status": system_status,
        "data_source": "simulator",
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "services": {
            "total": total_services,
            "healthy": healthy_services,
            "degraded": degraded_services,
            "critical": critical_services
        },
        "incidents": {
            "total_active": len(active_incidents),
            "p0": p0_count,
            "p1": p1_count,
            "p2": p2_count,
            "p3": p3_count
        },
        "security": {
            "open_vulnerabilities": len(open_vulns),
            "critical_cves": critical_vulns,
            "high_cves": high_vulns,
            "suspicious_iam_events": suspicious_iam
        },
        "deployments": {
            "recent_count": len(recent_deployments),
            "avg_risk_score": round(float(avg_risk), 2)
        },
        "recent_activity": [
            {
                "id": ev.id,
                "timestamp": ev.timestamp.isoformat(),
                "title": ev.title,
                "description": ev.description,
                "type": ev.entry_type,
                "incident_id": ev.incident_id
            }
            for ev in recent_events
        ]
    }


@router.get("/value-report")
def get_value_report(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Calculate MTTD and MTTR strictly from stored incident & investigation timestamps."""
    incidents = db.query(Incident).all()
    investigations = db.query(Investigation).order_by(Investigation.created_at.asc()).all()
    verified_actions = db.query(ActionRequest).filter(ActionRequest.status == ActionStatus.VERIFIED).count()

    first_inv_by_incident = {}
    for inv in investigations:
        if inv.incident_id not in first_inv_by_incident:
            first_inv_by_incident[inv.incident_id] = inv.created_at

    mttd_minutes = []
    mttr_minutes = []
    for inc in incidents:
        if inc.id in first_inv_by_incident and inc.triggered_at:
            diff_min = (first_inv_by_incident[inc.id] - inc.triggered_at).total_seconds() / 60.0
            if diff_min >= 0:
                mttd_minutes.append(diff_min)
        if inc.resolved_at and inc.triggered_at:
            res_min = (inc.resolved_at - inc.triggered_at).total_seconds() / 60.0
            if res_min >= 0:
                mttr_minutes.append(res_min)

    return {
        "data_source": "simulator",
        "is_simulated": True,
        "total_incidents": len(incidents),
        "investigated_incidents": len(first_inv_by_incident),
        "resolved_incidents": len(mttr_minutes),
        "verified_remediations": verified_actions,
        "mttd_minutes": round(sum(mttd_minutes) / len(mttd_minutes), 1) if mttd_minutes else None,
        "mttr_minutes": round(sum(mttr_minutes) / len(mttr_minutes), 1) if mttr_minutes else None,
    }
