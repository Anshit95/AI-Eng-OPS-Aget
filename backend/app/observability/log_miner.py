import re
from collections import defaultdict
from datetime import datetime
from typing import List, Dict, Any, Optional

RE_UUID = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)
RE_IP = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b")
RE_HEX = re.compile(r"\b(?:0x)?[0-9a-f]{7,40}\b", re.I)
RE_NUM = re.compile(r"\b\d+(?:\.\d+)?\b")

def extract_log_template(message: str) -> str:
    """Drain-style parameter masking to convert raw log line into a canonical template."""
    t = RE_UUID.sub("<UUID>", message)
    t = RE_IP.sub("<IP>", t)
    t = RE_HEX.sub("<HEX>", t)
    t = RE_NUM.sub("<NUM>", t)
    return " ".join(t.split())

def mine_log_templates(
    logs: List[Any],
    deploy_timestamp: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Cluster raw LogEntry objects into templates with counts, pre/post-deploy trends,
    and anomaly flags for NEW patterns or sharp frequency spikes.
    """
    clusters: Dict[str, Dict[str, Any]] = {}

    for entry in logs:
        msg = getattr(entry, "message", None) or (entry.get("message", "") if isinstance(entry, dict) else "")
        level = getattr(entry, "level", None) or (entry.get("level", "INFO") if isinstance(entry, dict) else "INFO")
        ts = getattr(entry, "timestamp", None) or (entry.get("timestamp") if isinstance(entry, dict) else None)
        if isinstance(ts, str):
            try:
                ts = datetime.fromisoformat(ts)
            except Exception:
                ts = None

        tmpl = extract_log_template(msg)
        if tmpl not in clusters:
            clusters[tmpl] = {
                "template": tmpl,
                "level": level,
                "count": 0,
                "pre_deploy_count": 0,
                "post_deploy_count": 0,
                "sample_message": msg[:220],
            }

        c = clusters[tmpl]
        c["count"] += 1
        if deploy_timestamp and ts:
            if ts >= deploy_timestamp:
                c["post_deploy_count"] += 1
            else:
                c["pre_deploy_count"] += 1
        else:
            c["post_deploy_count"] += 1

    ranked = []
    for c in clusters.values():
        pre = c["pre_deploy_count"]
        post = c["post_deploy_count"]
        is_new = bool(deploy_timestamp and pre == 0 and post > 0)
        spike_ratio = round((post + 0.5) / (pre + 0.5), 2) if deploy_timestamp else float(c["count"])
        c["is_new_since_deploy"] = is_new
        c["frequency_spike_ratio"] = spike_ratio
        c["is_anomalous_pattern"] = is_new or (spike_ratio >= 2.5 and c["level"] in ("ERROR", "CRITICAL", "WARN"))
        ranked.append(c)

    ranked.sort(key=lambda x: (x["is_anomalous_pattern"], x["level"] == "ERROR", x["count"]), reverse=True)
    return {
        "total_raw_logs": len(logs),
        "unique_templates": len(ranked),
        "new_patterns_count": sum(1 for r in ranked if r["is_new_since_deploy"]),
        "clusters": ranked[:12],
    }
