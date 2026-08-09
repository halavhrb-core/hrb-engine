import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import models
from app.identity import normalize_email
from app.security import (
    create_access_token,
    get_updated_password_hash,
    verify_password,
)


async def authenticate_user(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    email: str,
    password: str,
) -> str | None:
    try:
        normalized_email = normalize_email(email)
    except ValueError:
        return None

    query = (
        select(models.User)
        .join(
            models.Tenant,
            models.Tenant.id == models.User.tenant_id,
        )
        .where(
            models.User.tenant_id == tenant_id,
            models.User.email == normalized_email,
            models.User.status == "active",
            models.Tenant.status == "active",
        )
    )

    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if user is None or user.status != "active":
        return None

    if user.password_hash is None:
        return None

    if not verify_password(password, user.password_hash):
        return None

    updated_password_hash = get_updated_password_hash(
        password,
        user.password_hash,
    )
    if updated_password_hash is not None:
        user.password_hash = updated_password_hash
        await db.commit()

    token = create_access_token(
        subject=str(user.id),
        extra_claims={
            "tenant_id": str(user.tenant_id),
            "email": user.email,
            "is_owner": user.is_owner,
        },
    )

    return token
