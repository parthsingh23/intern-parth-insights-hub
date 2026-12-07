from contextlib import ExitStack
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.security import create_access_token, hash_password


@pytest.fixture
def admin_client_factory():
    with ExitStack() as stack:

        def create_client(username: str):
            client = stack.enter_context(TestClient(app))

            with SessionLocal() as db:
                user = db.query(User).filter(User.username == username).one()
                token = create_access_token(str(user.user_id))

            client.cookies.set("access_token", token)
            return client

        yield create_client


@pytest.fixture
def temporary_user():
    username = f"test_admin_{uuid4().hex[:10]}"

    user = User(
        username=username,
        full_name="Temporary Admin Test User",
        email=f"{username}@test.example",
        password_hash=hash_password("TemporaryPassword!123"),
        role="viewer",
        region_scope=None,
        brand_scope=None,
        status="active",
    )

    with SessionLocal.begin() as db:
        db.add(user)
        db.flush()
        user_id = user.user_id

    yield {
        "user_id": user_id,
        "username": username,
    }

    with SessionLocal.begin() as db:
        db.execute(delete(User).where(User.user_id == user_id))


def test_admin_can_list_users_without_exposing_password_hashes(
    admin_client_factory,
):
    client = admin_client_factory("admin01")

    response = client.get("/admin/users")

    assert response.status_code == 200

    users = response.json()

    assert len(users) >= 15
    assert any(user["username"] == "admin01" for user in users)

    for user in users:
        assert "user_id" in user
        assert "username" in user
        assert "created_at" in user
        assert "password_hash" not in user
        assert "password" not in user


def test_viewer_cannot_list_users(admin_client_factory):
    client = admin_client_factory("viewer01")

    response = client.get("/admin/users")

    assert response.status_code == 403


def test_admin_can_disable_user(
    admin_client_factory,
    temporary_user,
):
    client = admin_client_factory("admin01")
    user_id = temporary_user["user_id"]

    response = client.patch(
        f"/admin/users/{user_id}/status",
        json={"status": "disabled"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "disabled"
    assert response.json()["user_id"] == user_id
    assert "password_hash" not in response.json()

    with SessionLocal() as db:
        user = db.get(User, user_id)

        assert user is not None
        assert user.status == "disabled"


def test_admin_can_reactivate_disabled_user(
    admin_client_factory,
    temporary_user,
):
    client = admin_client_factory("admin01")
    user_id = temporary_user["user_id"]

    with SessionLocal.begin() as db:
        user = db.get(User, user_id)
        user.status = "disabled"

    response = client.patch(
        f"/admin/users/{user_id}/status",
        json={"status": "active"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "active"

    with SessionLocal() as db:
        user = db.get(User, user_id)

        assert user.status == "active"


def test_admin_cannot_disable_own_account(admin_client_factory):
    client = admin_client_factory("admin01")

    with SessionLocal() as db:
        admin = db.query(User).filter(User.username == "admin01").one()
        admin_id = admin.user_id

    response = client.patch(
        f"/admin/users/{admin_id}/status",
        json={"status": "disabled"},
    )

    assert response.status_code == 400
    assert response.json()["error"]["message"] == (
        "You cannot disable your own account"
    )

    with SessionLocal() as db:
        admin = db.get(User, admin_id)

        assert admin.status == "active"


def test_admin_cannot_update_nonexistent_user(admin_client_factory):
    client = admin_client_factory("admin01")

    response = client.patch(
        "/admin/users/999999999/status",
        json={"status": "disabled"},
    )

    assert response.status_code == 404


def test_viewer_cannot_update_user_status(
    admin_client_factory,
    temporary_user,
):
    client = admin_client_factory("viewer01")

    response = client.patch(
        f"/admin/users/{temporary_user['user_id']}/status",
        json={"status": "disabled"},
    )

    assert response.status_code == 403

    with SessionLocal() as db:
        user = db.get(User, temporary_user["user_id"])

        assert user.status == "active"


def test_admin_rejects_invalid_user_status(
    admin_client_factory,
    temporary_user,
):
    client = admin_client_factory("admin01")

    response = client.patch(
        f"/admin/users/{temporary_user['user_id']}/status",
        json={"status": "suspended"},
    )

    assert response.status_code == 422
