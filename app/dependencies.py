import uuid
from typing import Any

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import models
from app.database import get_db
from app.security import decode_access_token


bearer_scheme = HTTPBearer(auto_error=False)


def _authentication_error(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
    )


async def get_current_token_payload(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if credentials is None:
        raise _authentication_error("Missing authentication token")

    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise _authentication_error("Invalid or expired authentication token")

    try:
        user_id = uuid.UUID(str(payload["sub"]))
        tenant_id = uuid.UUID(str(payload["tenant_id"]))
    except (KeyError, TypeError, ValueError) as exc:
        raise _authentication_error("Invalid authentication identity") from exc

    query = (
        select(models.User, models.Tenant)
        .join(models.Tenant, models.Tenant.id == models.User.tenant_id)
        .where(
            models.User.id == user_id,
            models.User.tenant_id == tenant_id,
            models.User.status == "active",
            models.Tenant.status == "active",
        )
    )
    result = await db.execute(query)
    row = result.first()

    if row is None:
        raise _authentication_error("Authentication identity is inactive")

    user, tenant = row
    canonical_payload = dict(payload)
    canonical_payload["sub"] = str(user.id)
    canonical_payload["tenant_id"] = str(tenant.id)
    canonical_payload["email"] = user.email
    canonical_payload["is_owner"] = bool(user.is_owner)
    return canonical_payload


async def get_tenant_id(
    x_tenant_id: str = Header(..., alias="X-Tenant-ID"),
) -> uuid.UUID:
    try:
        return uuid.UUID(x_tenant_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid X-Tenant-ID header",
        ) from exc
