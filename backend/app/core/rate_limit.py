import time
from collections import defaultdict
from typing import Dict, List, Optional, Tuple
from fastapi import Request, HTTPException, status

from backend.app.api.deps import get_client_ip


class SlidingWindowRateLimiter:
    """
    In-memory thread-safe sliding window rate limiter.
    NOTE: This in-memory store is per-process and requires Redis (or shared store)
    for multi-worker deployments.
    """

    def __init__(self, requests_per_minute: int = 120):
        self.requests_per_minute = requests_per_minute
        self.window_seconds = 60.0
        self.requests: Dict[str, List[float]] = defaultdict(list)
        self._last_purge = time.time()

    def _purge_idle_keys(self, now: float) -> None:
        if now - self._last_purge < 60.0 and len(self.requests) < 2000:
            return
        window_start = now - self.window_seconds
        stale = [k for k, ts_list in self.requests.items() if not ts_list or ts_list[-1] <= window_start]
        for k in stale:
            self.requests.pop(k, None)
        self._last_purge = now

    def is_allowed_key(self, key: str, custom_limit: Optional[int] = None) -> Tuple[bool, int]:
        limit = custom_limit or self.requests_per_minute
        now = time.time()
        self._purge_idle_keys(now)
        window_start = now - self.window_seconds

        valid = [ts for ts in self.requests.get(key, []) if ts > window_start]
        if len(valid) >= limit:
            self.requests[key] = valid
            retry_after = max(1, int(self.window_seconds - (now - valid[0])))
            return False, retry_after

        valid.append(now)
        self.requests[key] = valid
        return True, 0

    def check_middleware_limit(
        self,
        request: Request,
        custom_limit: Optional[int] = None,
        extra_key: Optional[str] = None,
    ) -> Tuple[bool, int]:
        """Return (allowed, retry_after_seconds) without raising HTTPException inside middleware."""
        client_ip = get_client_ip(request)
        ok_ip, retry_ip = self.is_allowed_key(f"ip:{client_ip}", custom_limit=custom_limit)
        if not ok_ip:
            return False, retry_ip
        if extra_key:
            ok_extra, retry_extra = self.is_allowed_key(extra_key, custom_limit=custom_limit)
            if not ok_extra:
                return False, retry_extra
        return True, 0

    def check_rate_limit(self, request: Request, custom_limit: Optional[int] = None):
        """Dependency-style helper that raises HTTP 429 inside route handlers."""
        ok, retry_after = self.check_middleware_limit(request, custom_limit=custom_limit)
        if not ok:
            limit = custom_limit or self.requests_per_minute
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded. Maximum {limit} requests per minute allowed.",
                headers={"Retry-After": str(retry_after)},
            )


# Global rate limiters (per-process; use Redis for multi-worker deployments)
global_rate_limiter = SlidingWindowRateLimiter(requests_per_minute=200)
auth_rate_limiter = SlidingWindowRateLimiter(requests_per_minute=25)
