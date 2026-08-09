import uuid
from typing import Any

from fastapi import Depends, HTTPException, status

from app.dependencies import get_current_token_payload, get_tenant_id


async def require_authenticated(
    payload: dict[str, Any] = Depends(get_current_token_payload),
) -> dict[str, Any]:
    return payload


async def require_same_tenant(
    tenant_id: uuid.UUID = Depends(get_tenant_id),
    payload: dict[str, Any] = Depends(get_current_token_payload),
) -> uuid.UUID:
    token_tenant_id = payload.get("tenant_id")

    if token_tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing tenant claim",
        )

    try:
        parsed_token_tenant_id = uuid.UUID(str(token_tenant_id))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid tenant claim",
        ) from exc

    enforce_tenant_scope(
        requested_tenant_id=tenant_id,
        authorized_tenant_id=parsed_token_tenant_id,
    )
    return tenant_id


def enforce_tenant_scope(
    requested_tenant_id: uuid.UUID,
    authorized_tenant_id: uuid.UUID,
) -> None:
    if requested_tenant_id != authorized_tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tenant access denied",
        )


async def require_owner(
    payload: dict[str, Any] = Depends(get_current_token_payload),
) -> dict[str, Any]:
    if payload.get("is_owner") is not True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner access required",
        )

    return payload
