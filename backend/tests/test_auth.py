from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.rate_limiter import login_rate_limiter
from backend.app.security import (
    create_access_token,
    get_jwt_settings,
    hash_password,
)


@pytest.fixture
def client():
    login_rate_limiter.reset()

    with TestClient(app) as test_client:
        yield test_client

    login_rate_limiter.reset()


@pytest.fixture
def test_user_factory():
    created_usernames = []

    def create_user(username: str, status: str = "active"):
        password = "TestPassword!123"

        user = User(
            username=username,
            full_name="Authentication Test User",
            email=f"{username}@test.example",
            password_hash=hash_password(password),
            role="viewer",
            region_scope=None,
            brand_scope=None,
            status=status,
        )

        with SessionLocal.begin() as db:
            db.add(user)

        created_usernames.append(username)

        return {
            "username": username,
            "password": password,
        }

    yield create_user

    with SessionLocal.begin() as db:
        db.execute(delete(User).where(User.username.in_(created_usernames)))


def test_login_success_sets_httponly_cookie(client, test_user_factory):
    credentials = test_user_factory("test_login_success")

    response = client.post("/auth/login", json=credentials)

    assert response.status_code == 200
    assert response.json()["message"] == "Login successful"
    assert response.json()["user"]["username"] == credentials["username"]

    cookie_header = response.headers.get("set-cookie", "").lower()

    assert "access_token=" in cookie_header
    assert "httponly" in cookie_header


def test_login_rejects_incorrect_password(client, test_user_factory):
    credentials = test_user_factory("test_wrong_password")

    credentials["password"] = "IncorrectPassword!123"

    response = client.post("/auth/login", json=credentials)

    assert response.status_code == 401
    assert response.json()["error"]["message"] == (
        "Invalid username or password. Please try again."
    )


def test_login_rejects_unknown_username(client):
    response = client.post(
        "/auth/login",
        json={
            "username": "nonexistent_test_user",
            "password": "TestPassword!123",
        },
    )

    assert response.status_code == 401
    assert response.json()["error"]["message"] == (
        "Invalid username or password. Please try again."
    )


def test_login_rejects_disabled_user(client, test_user_factory):
    credentials = test_user_factory(
        "test_disabled_user",
        status="disabled",
    )

    response = client.post("/auth/login", json=credentials)

    assert response.status_code == 403
    assert response.json()["error"]["message"] == (
        "Your account is disabled. Please contact your administrator."
    )
    assert "access_token" not in response.cookies


def test_get_me_returns_authenticated_user(client, test_user_factory):
    credentials = test_user_factory("test_get_me")

    login_response = client.post("/auth/login", json=credentials)

    assert login_response.status_code == 200

    me_response = client.get("/auth/me")

    assert me_response.status_code == 200
    assert me_response.json()["username"] == credentials["username"]
    assert me_response.json()["role"] == "viewer"


def test_get_me_rejects_missing_authentication(client):
    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Authentication required"


def test_get_me_rejects_tampered_token(
    client,
    test_user_factory,
):
    credentials = test_user_factory("test_tampered_token")

    with SessionLocal() as db:
        user = db.query(User).filter(User.username == credentials["username"]).one()
        token = create_access_token(str(user.user_id))

    header, payload, signature = token.split(".")

    replacement = "A" if signature[0] != "A" else "B"
    tampered_token = f"{header}.{payload}.{replacement}{signature[1:]}"

    client.cookies.set("access_token", tampered_token)

    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["message"] == (
        "Invalid or expired authentication token"
    )


def test_get_me_rejects_expired_token(
    client,
    test_user_factory,
):
    credentials = test_user_factory("test_expired_token")

    with SessionLocal() as db:
        user = db.query(User).filter(User.username == credentials["username"]).one()

        user_id = user.user_id

    secret_key, algorithm, _ = get_jwt_settings()

    now = datetime.now(timezone.utc)

    expired_payload = {
        "sub": str(user_id),
        "iat": now - timedelta(minutes=2),
        "exp": now - timedelta(minutes=1),
    }

    expired_token = jwt.encode(
        expired_payload,
        secret_key,
        algorithm=algorithm,
    )

    client.cookies.set("access_token", expired_token)

    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["message"] == (
        "Invalid or expired authentication token"
    )


def test_login_blocks_sixth_attempt_within_one_minute(client):
    credentials = {
        "username": "rate_limit_test_user",
        "password": "IncorrectPassword!123",
    }

    for _ in range(5):
        response = client.post("/auth/login", json=credentials)
        assert response.status_code == 401

    response = client.post("/auth/login", json=credentials)

    assert response.status_code == 429
    assert response.json()["error"]["message"] == (
        "Too many login attempts. Try again later."
    )
    assert int(response.headers["Retry-After"]) > 0


def test_login_rate_limit_is_independent_per_username(client):
    credentials_a = {
        "username": "rate_limit_user_a",
        "password": "IncorrectPassword!123",
    }
    credentials_b = {
        "username": "rate_limit_user_b",
        "password": "IncorrectPassword!123",
    }

    for _ in range(5):
        response = client.post("/auth/login", json=credentials_a)
        assert response.status_code == 401

    blocked_response = client.post("/auth/login", json=credentials_a)
    independent_response = client.post("/auth/login", json=credentials_b)

    assert blocked_response.status_code == 429
    assert independent_response.status_code == 401


def test_login_failures_do_not_reveal_account_existence(
    client,
    test_user_factory,
):
    active_credentials = test_user_factory("test_consistent_active")
    disabled_credentials = test_user_factory(
        "test_consistent_disabled",
        status="disabled",
    )

    wrong_password_response = client.post(
        "/auth/login",
        json={
            "username": active_credentials["username"],
            "password": "WrongPassword!123",
        },
    )

    unknown_user_response = client.post(
        "/auth/login",
        json={
            "username": "test_consistent_unknown",
            "password": "WrongPassword!123",
        },
    )

    disabled_user_response = client.post(
        "/auth/login",
        json=disabled_credentials,
    )

    for response in (
        wrong_password_response,
        unknown_user_response,
    ):
        assert response.status_code == 401
        assert response.json()["error"]["message"] == (
            "Invalid username or password. Please try again."
        )
        assert "access_token" not in response.cookies

    assert disabled_user_response.status_code == 403
    assert disabled_user_response.json()["error"]["message"] == (
        "Your account is disabled. Please contact your administrator."
    )
    assert "access_token" not in disabled_user_response.cookies


def test_successful_logins_do_not_consume_failure_limit(
    client,
    test_user_factory,
):
    credentials = test_user_factory("test_success_not_limited")

    for _ in range(6):
        response = client.post("/auth/login", json=credentials)
        assert response.status_code == 200

    invalid_credentials = {
        "username": credentials["username"],
        "password": "WrongPassword!123",
    }

    for _ in range(5):
        response = client.post(
            "/auth/login",
            json=invalid_credentials,
        )
        assert response.status_code == 401

    response = client.post(
        "/auth/login",
        json=invalid_credentials,
    )

    assert response.status_code == 429
