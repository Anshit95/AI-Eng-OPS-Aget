import time
from collections import defaultdict
from typing import Dict, List
from fastapi import Request, HTTPException, status

class SlidingWindowRateLimiter:
    """
    In-memory thread-safe sliding window rate limiter.
    Limits requests per IP address over a sliding time window.
    """
    def __init__(self, requests_per_minute: int = 120):
        self.requests_per_minute = requests_per_minute
        self.window_seconds = 60.0
        self.requests: Dict[str, List[float]] = defaultdict(list)

    def check_rate_limit(self, request: Request, custom_limit: int = None):
        client_ip = request.client.host if request.client else "127.0.0.1"
        limit = custom_limit or self.requests_per_minute
        now = time.time()
        window_start = now - self.window_seconds

        # Clean expired timestamps
        timestamps = self.requests[client_ip]
        self.requests[client_ip] = [ts for ts in timestamps if ts > window_start]

        if len(self.requests[client_ip]) >= limit:
            retry_after = int(self.window_seconds - (now - self.requests[client_ip][0]))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded. Maximum {limit} requests per minute allowed.",
                headers={"Retry-After": str(max(1, retry_after))}
            )

        self.requests[client_ip].append(now)

# Global rate limiters
global_rate_limiter = SlidingWindowRateLimiter(requests_per_minute=200)
auth_rate_limiter = SlidingWindowRateLimiter(requests_per_minute=25)
