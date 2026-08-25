from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

import jwt
from jwt import InvalidTokenError
from passlib.context import CryptContext
from passlib.exc import UnknownHashError

from app.config import settings

ALGORITHM = "HS256"
_ACCESS_KIND = "access"
_RESERVED_CLAIMS = {"sub", "exp", "iat", "jti", "iss", "aud", "token_type"}
_REQUIRED_CLAIMS = _RESERVED_CLAIMS

pwd_context = CryptContext(
    schemes=["bcrypt_sha256", "bcrypt"],
    deprecated=["bcrypt"],
)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except (UnknownHashError, ValueError, TypeError):
        return False


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def get_updated_password_hash(
    plain_password: str,
    hashed_password: str,
) -> str | None:
    try:
        if not pwd_context.needs_update(hashed_password):
            return None
    except (UnknownHashError, ValueError, TypeError):
        return None
    return get_password_hash(plain_password)


def create_access_token(
    subject: str,
    extra_claims: dict[str, Any] | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    if not subject:
        raise ValueError("token subject is required")

    supplied_claims = extra_claims or {}
    conflicts = _RESERVED_CLAIMS.intersection(supplied_claims)
    if conflicts:
        names = ", ".join(sorted(conflicts))
        raise ValueError(f"reserved token claims cannot be overridden: {names}")

    if expires_delta is not None and expires_delta <= timedelta(0):
        raise ValueError("access token lifetime must be positive")

    issued_at = datetime.now(timezone.utc)
    token_lifetime = (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    expire = issued_at + token_lifetime

    payload: dict[str, Any] = {
        "sub": subject,
        "exp": expire,
        "iat": issued_at,
        "jti": str(uuid4()),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "token_type": _ACCESS_KIND,
        **supplied_claims,
    }

    return jwt.encode(
        payload,
        settings.secret_key,
        algorithm=ALGORITHM,
    )


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[ALGORITHM],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
        )

        if not _REQUIRED_CLAIMS.issubset(payload):
            return None

        if not all(str(payload[claim]).strip() for claim in _REQUIRED_CLAIMS):
            return None

        if payload["token_type"] != _ACCESS_KIND:
            return None

        return payload
    except (InvalidTokenError, ValueError, TypeError):
        return None
