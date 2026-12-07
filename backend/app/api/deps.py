import hashlib
import json
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import decode_access_token
from backend.app.models.user import User, UserRole
from backend.app.models.investigation import AuditLog, RevokedToken

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)
ACCESS_COOKIE_NAME = "ops_access_token"


def get_client_ip(request: Optional[Request]) -> str:
    """Resolve real client IP honoring TRUSTED_PROXY_COUNT."""
    if request is None:
        return "127.0.0.1"
    direct_ip = request.client.host if request.client and request.client.host else "127.0.0.1"
    trusted = max(0, settings.TRUSTED_PROXY_COUNT)
    if trusted > 0:
        xff = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                idx = max(0, len(parts) - trusted)
                return parts[idx]
    return direct_ip


def extract_bearer_or_cookie_token(request: Request, bearer_token: Optional[str]) -> Optional[str]:
    if bearer_token:
        return bearer_token
    return request.cookies.get(ACCESS_COOKIE_NAME)


def get_current_user(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    raw_token = extract_bearer_or_cookie_token(request, token)
    if not raw_token:
        raise credentials_exception

    payload = decode_access_token(raw_token)
    if payload is None:
        raise credentials_exception

    jti = payload.get("jti")
    if jti and db.query(RevokedToken).filter(RevokedToken.jti == jti).first():
        raise credentials_exception

    email: Optional[str] = payload.get("sub")
    if email is None:
        raise credentials_exception

    user = db.query(User).filter(User.email == email).first()
    if user is None or not user.is_active:
        raise credentials_exception
    return user


def require_role(allowed_roles: List[UserRole]):
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation not permitted. Required role: {[r.value for r in allowed_roles]}, your role: {current_user.role.value}",
            )
        return current_user
    return role_checker


def record_audit(
    db: Session,
    user: Optional[User],
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    details: Optional[dict] = None,
    ip_address: Optional[str] = None,
    request: Optional[Request] = None,
) -> AuditLog:
    """Append an immutable SHA-256 hash-chained audit entry stored at write time."""
    resolved_ip = ip_address or get_client_ip(request)
    latest = db.query(AuditLog).order_by(AuditLog.id.desc()).first()
    prev_hash = latest.hash if (latest and latest.hash) else ("0" * 64)

    ts = datetime.now(timezone.utc).replace(tzinfo=None)
    audit_entry = AuditLog(
        user_id=user.id if user else None,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id else None,
        details_json=json.dumps(details or {}),
        ip_address=resolved_ip,
        prev_hash=prev_hash,
        timestamp=ts,
    )
    db.add(audit_entry)
    db.flush()

    raw_string = f"{audit_entry.id}:{audit_entry.timestamp.isoformat()}:{audit_entry.action}:{audit_entry.user_id}:{prev_hash}"
    audit_entry.hash = hashlib.sha256(raw_string.encode("utf-8")).hexdigest()
    db.commit()
    db.refresh(audit_entry)
    return audit_entry
