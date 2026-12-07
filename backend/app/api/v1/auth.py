from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import (
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    validate_password_policy,
)
from backend.app.models.user import User, UserRole
from backend.app.models.investigation import RevokedToken
from backend.app.schemas.auth import Token, UserResponse, LoginRequest, UserCreateRequest
from backend.app.api.deps import (
    get_current_user,
    require_role,
    record_audit,
    get_client_ip,
    oauth2_scheme,
    extract_bearer_or_cookie_token,
)

router = APIRouter()

MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


class RefreshTokenRequest(BaseModel):
    refresh_token: str


def _authenticate_user(db: Session, email: str, password: str, request: Request) -> User:
    client_ip = get_client_ip(request)
    user = db.query(User).filter(User.email == email).first()
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)

    if user and user.locked_until and user.locked_until > now_naive:
        record_audit(
            db, user, "USER_LOGIN_LOCKED", "User", str(user.id),
            {"email": email, "locked_until": user.locked_until.isoformat()},
            request=request, ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Account is temporarily locked due to repeated failed login attempts. Try again later.",
        )

    if not user or not verify_password(password, user.hashed_password):
        if user:
            user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
            if user.failed_login_attempts >= MAX_FAILED_ATTEMPTS:
                user.locked_until = now_naive + timedelta(minutes=LOCKOUT_MINUTES)
            db.commit()
        record_audit(
            db, user, "USER_LOGIN_FAILED", "User", str(user.id) if user else None,
            {"email": email, "failed_attempts": user.failed_login_attempts if user else 1},
            request=request, ip_address=client_ip,
        )
        if user and user.locked_until and user.locked_until > now_naive:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail="Account locked for 15 minutes after 5 failed login attempts.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user account")

    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()
    return user


def _issue_token_pair(user: User) -> dict:
    claims = {"sub": user.email, "role": user.role.value, "id": user.id}
    return {
        "access_token": create_access_token(data=claims),
        "refresh_token": create_refresh_token(data=claims),
        "token_type": "bearer",
        "role": user.role.value,
        "email": user.email,
        "full_name": user.full_name,
    }


@router.post("/login", response_model=Token)
def login_for_access_token(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = _authenticate_user(db, form_data.username, form_data.password, request)
    record_audit(db, user, "USER_LOGIN_SUCCESS", "User", str(user.id), {"email": user.email}, request=request)
    return _issue_token_pair(user)


@router.post("/login/json", response_model=Token)
def login_json(
    request: Request,
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    user = _authenticate_user(db, payload.email, payload.password, request)
    record_audit(db, user, "USER_LOGIN_SUCCESS", "User", str(user.id), {"email": user.email}, request=request)
    return _issue_token_pair(user)


@router.post("/refresh", response_model=Token)
def refresh_access_token(
    request: Request,
    payload: RefreshTokenRequest,
    db: Session = Depends(get_db),
):
    """Rotate refresh token (revoking old jti) and issue fresh access + refresh tokens."""
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    if not decoded:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    jti = decoded.get("jti")
    if db.query(RevokedToken).filter(RevokedToken.jti == jti).first():
        raise HTTPException(status_code=401, detail="Refresh token has been revoked")

    user = db.query(User).filter(User.email == decoded.get("sub")).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")

    exp_ts = datetime.fromtimestamp(decoded["exp"], tz=timezone.utc).replace(tzinfo=None)
    db.add(RevokedToken(jti=jti, expires_at=exp_ts))
    db.commit()

    record_audit(db, user, "TOKEN_REFRESHED", "User", str(user.id), request=request)
    return _issue_token_pair(user)


@router.post("/logout")
def logout_user(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
    payload: Optional[RefreshTokenRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Server-side revoke current access token (and optional refresh token)."""
    raw_access = extract_bearer_or_cookie_token(request, bearer_token)
    for tok, ttype in [(raw_access, "access"), (payload.refresh_token if payload else None, "refresh")]:
        if not tok:
            continue
        dec = decode_token(tok, expected_type=ttype)
        if dec and dec.get("jti"):
            if not db.query(RevokedToken).filter(RevokedToken.jti == dec["jti"]).first():
                exp_ts = datetime.fromtimestamp(dec["exp"], tz=timezone.utc).replace(tzinfo=None)
                db.add(RevokedToken(jti=dec["jti"], expires_at=exp_ts))
    db.commit()
    record_audit(db, current_user, "USER_LOGOUT", "User", str(current_user.id), request=request)
    return {"status": "LOGGED_OUT"}


@router.get("/me", response_model=UserResponse)
def read_users_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/users", response_model=UserResponse, status_code=201)
def create_user(
    request: Request,
    payload: UserCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role([UserRole.ADMINISTRATOR])),
):
    """Administrator-only user creation enforcing minimum password policy (12+ chars)."""
    try:
        validate_password_policy(payload.password)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=409, detail="User with that email already exists")

    try:
        role_enum = UserRole(payload.role)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid role: {payload.role}")

    new_user = User(
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=role_enum,
        team_id=payload.team_id,
        is_active=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    record_audit(
        db, current_user, "USER_CREATED", "User", str(new_user.id),
        {"created_email": new_user.email, "role": role_enum.value}, request=request,
    )
    return new_user
