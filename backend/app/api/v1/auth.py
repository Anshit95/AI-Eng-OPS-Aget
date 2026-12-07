from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import (
    verify_password,
    create_access_token,
    hash_password,
    validate_password_policy,
)
from backend.app.models.user import User, UserRole
from backend.app.schemas.auth import Token, UserResponse, LoginRequest, UserCreateRequest
from backend.app.api.deps import get_current_user, require_role, record_audit, get_client_ip

router = APIRouter()

MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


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


@router.post("/login", response_model=Token)
def login_for_access_token(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = _authenticate_user(db, form_data.username, form_data.password, request)
    access_token = create_access_token(
        data={"sub": user.email, "role": user.role.value, "id": user.id}
    )
    record_audit(db, user, "USER_LOGIN_SUCCESS", "User", str(user.id), {"email": user.email}, request=request)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role.value,
        "email": user.email,
        "full_name": user.full_name,
    }


@router.post("/login/json", response_model=Token)
def login_json(
    request: Request,
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    user = _authenticate_user(db, payload.email, payload.password, request)
    access_token = create_access_token(
        data={"sub": user.email, "role": user.role.value, "id": user.id}
    )
    record_audit(db, user, "USER_LOGIN_SUCCESS", "User", str(user.id), {"email": user.email}, request=request)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role.value,
        "email": user.email,
        "full_name": user.full_name,
    }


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
