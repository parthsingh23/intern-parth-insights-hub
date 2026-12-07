import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete

from backend.app.database.session import SessionLocal
from backend.app.dependencies import require_permission
from backend.app.models.user import User
from backend.app.security import create_access_token, hash_password


@pytest.fixture
def test_user_factory():
    created_usernames = []

    def create_user(username: str, role: str):
        password = "TestPassword!123"

        user = User(
            username=username,
            full_name="Permission Test User",
            email=f"{username}@test.example",
            password_hash=hash_password(password),
            role=role,
            region_scope=None,
            brand_scope=None,
            status="active",
        )

        with SessionLocal.begin() as db:
            db.add(user)
            db.flush()
            user_id = user.user_id

        created_usernames.append(username)

        return {
            "user_id": user_id,
            "username": username,
            "password": password,
        }

    yield create_user

    with SessionLocal.begin() as db:
        db.execute(delete(User).where(User.username.in_(created_usernames)))


@pytest.fixture
def permission_client_factory():
    clients = []

    def create_client(permission: str, user_id: int):
        test_app = FastAPI()

        @test_app.get("/protected")
        def protected_route(
            current_user: User = Depends(require_permission(permission)),
        ):
            return {
                "message": "Access granted",
                "username": current_user.username,
            }

        client = TestClient(test_app)

        token = create_access_token(str(user_id))
        client.cookies.set("access_token", token)

        clients.append(client)

        return client

    yield create_client

    for client in clients:
        client.close()


def test_admin_can_manage_users(
    test_user_factory,
    permission_client_factory,
):
    user = test_user_factory("permission_admin", "admin")

    client = permission_client_factory("manage_users", user["user_id"])

    response = client.get("/protected")

    assert response.status_code == 200
    assert response.json()["username"] == user["username"]


def test_viewer_cannot_manage_users(
    test_user_factory,
    permission_client_factory,
):
    user = test_user_factory("permission_viewer", "viewer")

    client = permission_client_factory("manage_users", user["user_id"])

    response = client.get("/protected")

    assert response.status_code == 403
    assert response.json()["detail"] == (
        "You do not have permission to perform this action"
    )


def test_analyst_cannot_export_data(
    test_user_factory,
    permission_client_factory,
):
    user = test_user_factory("permission_analyst", "analyst")

    client = permission_client_factory("export_data", user["user_id"])

    response = client.get("/protected")

    assert response.status_code == 403


def test_viewer_can_view_sales(
    test_user_factory,
    permission_client_factory,
):
    user = test_user_factory("permission_sales_viewer", "viewer")

    client = permission_client_factory("view_sales", user["user_id"])

    response = client.get("/protected")

    assert response.status_code == 200


def test_unknown_permission_is_rejected():
    with pytest.raises(ValueError, match="Unknown permission"):
        require_permission("delete_database")
