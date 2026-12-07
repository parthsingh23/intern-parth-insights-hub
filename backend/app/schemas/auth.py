from pydantic import BaseModel, ConfigDict


class LoginRequest(BaseModel):
    username: str
    password: str


class AuthenticatedUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    username: str
    full_name: str
    email: str
    role: str
    region_scope: str | None
    brand_scope: str | None
    status: str
    permissions: dict[str, bool]


class LoginResponse(BaseModel):
    message: str
    user: AuthenticatedUser
