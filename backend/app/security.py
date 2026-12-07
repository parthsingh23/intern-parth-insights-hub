import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import jwt
from dotenv import load_dotenv
from pwdlib import PasswordHash

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")

password_hasher = PasswordHash.recommended()

DUMMY_PASSWORD_HASH = password_hasher.hash(
    "emami-authentication-dummy-password-not-a-real-account"
)


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return password_hasher.verify(password, password_hash)


def get_jwt_settings() -> tuple[str, str, int]:
    secret_key = os.getenv("JWT_SECRET_KEY")
    algorithm = os.getenv("JWT_ALGORITHM", "HS256")
    expiry_minutes = int(os.getenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "30"))

    if not secret_key or secret_key == "replace_with_a_secure_random_secret":
        raise RuntimeError("JWT_SECRET_KEY is not configured")

    if expiry_minutes <= 0:
        raise RuntimeError("JWT expiry must be greater than zero")

    if algorithm != "HS256":
        raise RuntimeError("Only HS256 is supported by this application")

    return secret_key, algorithm, expiry_minutes


def create_access_token(subject: str) -> str:
    secret_key, algorithm, expiry_minutes = get_jwt_settings()

    now = datetime.now(timezone.utc)

    payload = {
        "sub": subject,
        "iat": now,
        "exp": now + timedelta(minutes=expiry_minutes),
    }

    return jwt.encode(payload, secret_key, algorithm=algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    secret_key, algorithm, _ = get_jwt_settings()

    payload = jwt.decode(
        token,
        secret_key,
        algorithms=[algorithm],
        options={"require": ["sub", "iat", "exp"]},
    )

    if not isinstance(payload.get("sub"), str) or not payload["sub"].isdigit():
        raise jwt.InvalidTokenError("Invalid token subject")

    return payload
