"""Compatibility exports for the canonical authentication implementation."""

from app.security import (
    ALGORITHM,
    create_access_token,
    decode_access_token,
    get_password_hash,
    get_updated_password_hash,
    pwd_context,
    verify_password,
)

__all__ = [
    "ALGORITHM",
    "create_access_token",
    "decode_access_token",
    "get_password_hash",
    "get_updated_password_hash",
    "pwd_context",
    "verify_password",
]
