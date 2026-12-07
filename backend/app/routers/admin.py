from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.database.session import get_db
from backend.app.dependencies import require_permission
from backend.app.models.user import User
from backend.app.schemas.admin import AdminUserResponse, UserStatusUpdate

router = APIRouter(prefix="/admin", tags=["Administration"])

AdminUser = Annotated[
    User,
    Depends(require_permission("manage_users")),
]


@router.get("/users", response_model=list[AdminUserResponse])
def list_users(
    current_user: AdminUser,
    db: Session = Depends(get_db),
):
    users = db.scalars(select(User).order_by(User.user_id)).all()

    return users


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserResponse,
)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    current_user: AdminUser,
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    if user.user_id == current_user.user_id and payload.status == "disabled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot disable your own account",
        )

    user.status = payload.status

    db.commit()
    db.refresh(user)

    return user
