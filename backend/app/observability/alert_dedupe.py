import hashlib
from datetime import datetime
from typing import List, Dict, Any
from sqlalchemy.orm import Session

from backend.app.models.incident import Incident
from backend.app.models.investigation import AlertGroup
from backend.app.rag.embeddings import embeddings_provider, cosine_similarity

def deduplicate_alerts(
    alerts: List[Dict[str, Any]],
    similarity_threshold: float = 0.72,
    time_window_minutes: int = 45,
) -> Dict[str, Any]:
    """
    Group near-duplicate alerts using embedding cosine similarity + service/time proximity.
    Returns summary ratio e.g. '42 alerts -> 3 incidents' and grouped clusters.
    """
    if not alerts:
        return {"raw_alert_count": 0, "grouped_incident_count": 0, "summary_ratio": "0 alerts -> 0 incidents", "groups": []}

    groups: List[Dict[str, Any]] = []

    for idx, alert in enumerate(alerts):
        text = f"{alert.get('service_slug', '')} {alert.get('title', '')} {alert.get('message', '')}"
        vec = embeddings_provider.get_embedding(text)
        svc = alert.get("service_slug", "unknown")
        ts_raw = alert.get("timestamp")
        ts = datetime.fromisoformat(ts_raw) if isinstance(ts_raw, str) else (ts_raw or datetime.utcnow())

        matched_group = None
        for g in groups:
            if g["service_slug"] != svc:
                continue
            delta_min = abs((ts - g["latest_ts"]).total_seconds()) / 60.0
            if delta_min > time_window_minutes:
                continue
            sim = cosine_similarity(vec, g["centroid_vec"])
            if sim >= similarity_threshold or alert.get("title", "").lower() == g["title"].lower():
                matched_group = g
                break

        if matched_group:
            matched_group["alerts"].append(alert)
            matched_group["latest_ts"] = max(matched_group["latest_ts"], ts)
        else:
            groups.append({
                "group_key": hashlib.sha1(f"{svc}:{alert.get('title', idx)}".encode()).hexdigest()[:12],
                "service_slug": svc,
                "title": alert.get("title", f"Alert on {svc}"),
                "severity": alert.get("severity", "P2"),
                "latest_ts": ts,
                "centroid_vec": vec,
                "alerts": [alert],
            })

    formatted_groups = []
    for g in groups:
        formatted_groups.append({
            "group_key": g["group_key"],
            "service_slug": g["service_slug"],
            "title": g["title"],
            "severity": g["severity"],
            "alert_count": len(g["alerts"]),
            "sample_messages": [a.get("message", "") for a in g["alerts"][:3]],
        })

    raw_n = len(alerts)
    grp_n = len(formatted_groups)
    return {
        "raw_alert_count": raw_n,
        "grouped_incident_count": grp_n,
        "noise_reduction_pct": round((1.0 - grp_n / max(1, raw_n)) * 100.0, 1),
        "summary_ratio": f"{raw_n} alerts -> {grp_n} incidents",
        "groups": formatted_groups,
    }
