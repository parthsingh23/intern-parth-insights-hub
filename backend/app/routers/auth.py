import os

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.database.session import get_db
from backend.app.dependencies import get_current_user
from backend.app.models.role_permission import RolePermission
from backend.app.models.user import User
from backend.app.rate_limiter import login_rate_limiter
from backend.app.schemas.auth import (
    AuthenticatedUser,
    LoginRequest,
    LoginResponse,
)
from backend.app.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    get_jwt_settings,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

PERMISSION_FIELDS = (
    "view_dashboard",
    "view_sales",
    "export_data",
    "use_ai_chat",
    "manage_users",
)

INVALID_CREDENTIALS_MESSAGE = "Invalid username or password. Please try again."


def invalid_credentials() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=INVALID_CREDENTIALS_MESSAGE,
        headers={"WWW-Authenticate": "Bearer"},
    )


def serialize_user(db: Session, user: User) -> AuthenticatedUser:
    role_permissions = db.get(RolePermission, user.role)

    if role_permissions is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Role permissions not configured",
        )

    permissions = {
        field: bool(getattr(role_permissions, field)) for field in PERMISSION_FIELDS
    }

    return AuthenticatedUser(
        user_id=user.user_id,
        username=user.username,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        region_scope=user.region_scope,
        brand_scope=user.brand_scope,
        status=user.status,
        permissions=permissions,
    )


@router.post("/login", response_model=LoginResponse)
def login(
    credentials: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    is_limited, retry_after = login_rate_limiter.is_limited(credentials.username)

    if is_limited:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.scalar(select(User).where(User.username == credentials.username))

    if user is None:
        verify_password(credentials.password, DUMMY_PASSWORD_HASH)
        login_rate_limiter.record_failure(credentials.username)
        raise invalid_credentials()

    password_is_valid = verify_password(
        credentials.password,
        user.password_hash,
    )

    if not password_is_valid:
        login_rate_limiter.record_failure(credentials.username)
        raise invalid_credentials()

    if user.status != "active":
        login_rate_limiter.record_failure(credentials.username)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is disabled. Please contact your administrator.",
        )

    token = create_access_token(str(user.user_id))
    _, _, expiry_minutes = get_jwt_settings()

    response.set_cookie(
        key="access_token",
        value=token,
        max_age=expiry_minutes * 60,
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="lax",
        path="/",
    )

    return LoginResponse(
        message="Login successful",
        user=serialize_user(db, user),
    )


@router.get("/me", response_model=AuthenticatedUser)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return serialize_user(db, current_user)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key="access_token",
        path="/",
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="lax",
    )

    return {"message": "Logout successful"}
