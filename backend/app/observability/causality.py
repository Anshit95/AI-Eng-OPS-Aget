import math
from datetime import datetime
from typing import List, Dict, Any, Optional, Set
from sqlalchemy.orm import Session

from backend.app.models.service import Service, ServiceDependency, Deployment
from backend.app.models.observability import MetricObservation

def robust_seasonal_residuals(values: List[float], period: int = 6) -> Dict[str, Any]:
    """
    Seasonality-aware robust z-score residual detector using median/MAD.
    Works reliably even on short time series without synthetic training data.
    """
    n = len(values)
    if n < 4:
        return {"is_anomaly": False, "max_z": 0.0, "residuals": [], "changepoint_index": None}

    # Estimate local seasonal/rolling baseline using median of prior points
    residuals = []
    for i in range(n):
        window_start = max(0, i - period)
        baseline_slice = values[window_start:i] if i > 0 else values[:min(3, n)]
        sorted_b = sorted(baseline_slice)
        med = sorted_b[len(sorted_b) // 2]
        residuals.append(values[i] - med)

    sorted_abs = sorted(abs(r) for r in residuals)
    mad = sorted_abs[len(sorted_abs) // 2] or 1e-6
    z_scores = [round(r / (1.4826 * mad), 3) for r in residuals]

    # Simple binary-segmentation / CUSUM change-point detector
    mean_all = sum(values) / n
    best_idx = None
    best_gain = 0.0
    total_sse = sum((v - mean_all) ** 2 for v in values)

    for k in range(2, n - 1):
        left = values[:k]
        right = values[k:]
        m_l = sum(left) / len(left)
        m_r = sum(right) / len(right)
        sse_split = sum((v - m_l) ** 2 for v in left) + sum((v - m_r) ** 2 for v in right)
        gain = total_sse - sse_split
        # Require meaningful shift relative to variance
        if gain > best_gain and abs(m_r - m_l) > max(1.0, 1.5 * mad):
            best_gain = gain
            best_idx = k

    max_z = max(abs(z) for z in z_scores) if z_scores else 0.0
    return {
        "is_anomaly": max_z >= 3.5 or best_idx is not None,
        "max_z_score": round(max_z, 3),
        "latest_z_score": z_scores[-1] if z_scores else 0.0,
        "changepoint_index": best_idx,
        "changepoint_gain": round(best_gain, 3),
    }

def analyze_service_causality(
    db: Session,
    service_slug: str,
) -> Dict[str, Any]:
    """
    Run seasonality-aware anomaly + change-point detection on `service_slug`
    and its upstream dependencies to distinguish root cause vs downstream victim,
    and align change-points with recent deployments.
    """
    service = db.query(Service).filter(Service.slug == service_slug).first()
    if not service:
        return {"error": f"Service '{service_slug}' not found"}

    def _service_changepoint(svc_id: int) -> Optional[Dict[str, Any]]:
        obs = (
            db.query(MetricObservation)
            .filter(MetricObservation.service_id == svc_id)
            .order_by(MetricObservation.timestamp.asc())
            .all()
        )
        if len(obs) < 4:
            return None
        err_series = [o.error_rate for o in obs]
        lat_series = [o.latency_p99 for o in obs]
        res_err = robust_seasonal_residuals(err_series)
        res_lat = robust_seasonal_residuals(lat_series)

        cp_idx = res_err["changepoint_index"] or res_lat["changepoint_index"]
        cp_time = obs[cp_idx].timestamp if cp_idx is not None else None
        return {
            "is_anomaly": res_err["is_anomaly"] or res_lat["is_anomaly"],
            "error_z": res_err["max_z_score"],
            "latency_z": res_lat["max_z_score"],
            "changepoint_time": cp_time,
            "latest_error_rate": obs[-1].error_rate,
            "latest_latency_p99": obs[-1].latency_p99,
        }

    target_cp = _service_changepoint(service.id)
    latest_deploy = (
        db.query(Deployment)
        .filter(Deployment.service_id == service.id)
        .order_by(Deployment.created_at.desc())
        .first()
    )

    deploy_lag_minutes = None
    if target_cp and target_cp["changepoint_time"] and latest_deploy:
        delta = (target_cp["changepoint_time"] - latest_deploy.created_at).total_seconds() / 60.0
        deploy_lag_minutes = round(delta, 2)

    # Check upstream dependencies
    upstream_links = db.query(ServiceDependency).filter(ServiceDependency.downstream_service_id == service.id).all()
    upstream_candidates = []
    is_downstream_victim = False
    primary_upstream_culprit = None

    for link in upstream_links:
        up_svc = db.query(Service).filter(Service.id == link.upstream_service_id).first()
        if not up_svc:
            continue
        up_cp = _service_changepoint(up_svc.id)
        earlier_than_target = False
        if up_cp and up_cp["changepoint_time"] and target_cp and target_cp["changepoint_time"]:
            earlier_than_target = up_cp["changepoint_time"] < target_cp["changepoint_time"]
        elif up_cp and up_cp["is_anomaly"] and (not latest_deploy or (target_cp and not target_cp["is_anomaly"])):
            earlier_than_target = True

        if earlier_than_target and up_cp and up_cp["is_anomaly"]:
            is_downstream_victim = True
            primary_upstream_culprit = up_svc.slug

        upstream_candidates.append({
            "service_slug": up_svc.slug,
            "dependency_type": link.dependency_type,
            "is_anomalous": up_cp["is_anomaly"] if up_cp else False,
            "changepoint_time": up_cp["changepoint_time"].isoformat() if up_cp and up_cp["changepoint_time"] else None,
            "earlier_than_target": earlier_than_target,
        })

    # Compute transitive blast radius (all downstream services)
    downstream_blast: Set[str] = set()
    frontier = [service.id]
    visited = {service.id}
    while frontier:
        curr = frontier.pop(0)
        d_links = db.query(ServiceDependency).filter(ServiceDependency.upstream_service_id == curr).all()
        for dl in d_links:
            if dl.downstream_service_id not in visited:
                visited.add(dl.downstream_service_id)
                frontier.append(dl.downstream_service_id)
                ds = db.query(Service).filter(Service.id == dl.downstream_service_id).first()
                if ds:
                    downstream_blast.add(ds.slug)

    return {
        "service": service_slug,
        "target_changepoint": {
            "is_anomaly": target_cp["is_anomaly"] if target_cp else False,
            "error_z_score": target_cp["error_z"] if target_cp else 0.0,
            "latency_z_score": target_cp["latency_z"] if target_cp else 0.0,
            "changepoint_time": target_cp["changepoint_time"].isoformat() if target_cp and target_cp["changepoint_time"] else None,
            "latest_error_rate": target_cp["latest_error_rate"] if target_cp else 0.0,
            "latest_latency_p99": target_cp["latest_latency_p99"] if target_cp else 0.0,
        },
        "latest_deployment_version": latest_deploy.version if latest_deploy else None,
        "deploy_to_changepoint_lag_minutes": deploy_lag_minutes,
        "is_downstream_victim": is_downstream_victim,
        "primary_upstream_culprit": primary_upstream_culprit,
        "upstream_dependencies": upstream_candidates,
        "blast_radius_downstream_services": sorted(downstream_blast),
    }
