
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

password_hash = PasswordHash.recommended()

SECRET_KEY = os.getenv(
    "SECRET_KEY",
    "development-only-secret-change-before-deployment"
)

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

PASSWORD_RESET_TOKEN_EXPIRE_MINUTES = 30


def get_password_reset_token_expire_minutes() -> int:
    raw_value = os.getenv(
        "PASSWORD_RESET_TOKEN_EXPIRE_MINUTES",
        str(PASSWORD_RESET_TOKEN_EXPIRE_MINUTES)
    )

    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        return PASSWORD_RESET_TOKEN_EXPIRE_MINUTES

    return value if value > 0 else PASSWORD_RESET_TOKEN_EXPIRE_MINUTES


def generate_password_reset_token() -> str:
    return secrets.token_urlsafe(32)


def hash_password_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:
    return password_hash.verify(
        plain_password,
        hashed_password
    )


def create_access_token(user_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user_id),
        "exp": expire
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def decode_access_token(token: str) -> dict:
    return jwt.decode(
        token,
        SECRET_KEY,
        algorithms=[ALGORITHM]
    )
