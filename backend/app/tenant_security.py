import uuid

from fastapi import HTTPException, status


def ensure_same_tenant(
    requested_tenant_id: uuid.UUID,
    allowed_tenant_id: uuid.UUID,
) -> None:
    if requested_tenant_id != allowed_tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tenant mismatch is not allowed",
        )


def extract_tenant_id_from_payload(payload: dict) -> uuid.UUID:
    tenant_id = payload.get("tenant_id")

    if tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing tenant_id in token",
        )

    try:
        return uuid.UUID(str(tenant_id))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid tenant_id in token",
        ) from exc


def owner_can_access(payload: dict) -> bool:
    return payload.get("is_owner") is True
