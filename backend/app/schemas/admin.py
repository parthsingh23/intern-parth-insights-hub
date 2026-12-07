from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class AdminUserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    username: str
    full_name: str
    email: str
    role: str
    region_scope: str | None
    brand_scope: str | None
    status: str
    created_at: datetime


class UserStatusUpdate(BaseModel):
    status: Literal["active", "disabled"]
