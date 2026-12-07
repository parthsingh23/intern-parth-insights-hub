import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.rate_limiter import login_rate_limiter
from backend.app.security import hash_password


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
    assert response.json()["error"]["message"] == ("Invalid username or password")


def test_login_rejects_unknown_username(client):
    response = client.post(
        "/auth/login",
        json={
            "username": "nonexistent_test_user",
            "password": "TestPassword!123",
        },
    )

    assert response.status_code == 401
    assert response.json()["error"]["message"] == ("Invalid username or password")


def test_login_rejects_disabled_user(client, test_user_factory):
    credentials = test_user_factory(
        "test_disabled_user",
        status="disabled",
    )

    response = client.post("/auth/login", json=credentials)

    assert response.status_code == 403
    assert response.json()["error"]["message"] == "Account is disabled"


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
