import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import models
from app.core.security import create_access_token, verify_password


async def authenticate_user(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    email: str,
    password: str,
) -> str | None:
    query = select(models.User).where(
        models.User.tenant_id == tenant_id,
        models.User.email == email,
        models.User.status != "archived",
    )

    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if user is None:
        return None

    if user.password_hash is None:
        return None

    if not verify_password(password, user.password_hash):
        return None

    token = create_access_token(
        subject=str(user.id),
        extra_claims={
            "tenant_id": str(user.tenant_id),
            "email": user.email,
            "is_owner": user.is_owner,
        },
    )

    return token
