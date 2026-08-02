import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app import models


async def write_audit_log(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None = None,
    actor_user_id: uuid.UUID | None = None,
    metadata_json: dict[str, Any] | None = None,
) -> models.AuditLog:
    audit_record = models.AuditLog(
        tenant_id=tenant_id,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        metadata_json=metadata_json or {},
    )

    db.add(audit_record)
    await db.commit()
    await db.refresh(audit_record)

    return audit_record
