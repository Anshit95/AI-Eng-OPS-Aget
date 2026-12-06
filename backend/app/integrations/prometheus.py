from typing import Dict, Any, Optional
import httpx
from backend.app.core.config import settings

class PrometheusClient:
    """
    Real read integration for Prometheus HTTP API (`/api/v1/query`).
    Falls back cleanly with explicit status when PROMETHEUS_URL is unset.
    """
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or settings.PROMETHEUS_URL).rstrip("/")

    @property
    def is_configured(self) -> bool:
        return bool(self.base_url)

    def query_instant(self, promql: str) -> Dict[str, Any]:
        if not self.is_configured:
            return {
                "source": "SIMULATOR_FALLBACK",
                "configured": False,
                "message": "PROMETHEUS_URL is not configured; using NexaTech simulator telemetry.",
                "results": [],
            }
        try:
            resp = httpx.get(
                f"{self.base_url}/api/v1/query",
                params={"query": promql},
                timeout=5.0,
            )
            resp.raise_for_status()
            data = resp.json()
            return {
                "source": "PROMETHEUS_HTTP_API",
                "configured": True,
                "status": data.get("status"),
                "results": data.get("data", {}).get("result", []),
            }
        except Exception as e:
            return {
                "source": "PROMETHEUS_ERROR",
                "configured": True,
                "error": str(e),
                "results": [],
            }

prometheus_client = PrometheusClient()
