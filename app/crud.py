import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import models, schemas


async def get_by_id(
    db: AsyncSession,
    model: type,
    record_id: uuid.UUID,
    tenant_id: uuid.UUID | None = None,
):
    query = select(model).where(model.id == record_id)

    if tenant_id is not None and hasattr(model, "tenant_id"):
        query = query.where(model.tenant_id == tenant_id)

    result = await db.execute(query)
    return result.scalar_one_or_none()


async def list_by_tenant(
    db: AsyncSession,
    model: type,
    tenant_id: uuid.UUID,
    limit: int = 100,
    offset: int = 0,
):
    query = (
        select(model)
        .where(model.tenant_id == tenant_id)
        .offset(offset)
        .limit(limit)
    )

    result = await db.execute(query)
    return result.scalars().all()


async def create_record(
    db: AsyncSession,
    model: type,
    data: dict,
):
    record = model(**data)
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record


async def archive_record(
    db: AsyncSession,
    model: type,
    record_id: uuid.UUID,
    tenant_id: uuid.UUID,
):
    record = await get_by_id(
        db=db,
        model=model,
        record_id=record_id,
        tenant_id=tenant_id,
    )

    if record is None:
        return None

    record.status = "archived"
    record.archived_at = datetime.now(timezone.utc)
    record.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(record)
    return record


async def create_tenant(
    db: AsyncSession,
    data: schemas.TenantCreate,
):
    return await create_record(
        db=db,
        model=models.Tenant,
        data=data.model_dump(),
    )


async def create_organization(
    db: AsyncSession,
    data: schemas.OrganizationCreate,
):
    return await create_record(
        db=db,
        model=models.Organization,
        data=data.model_dump(),
    )


async def create_branch(
    db: AsyncSession,
    data: schemas.BranchCreate,
):
    return await create_record(
        db=db,
        model=models.Branch,
        data=data.model_dump(),
    )


async def create_user(
    db: AsyncSession,
    data: schemas.UserCreate,
):
    return await create_record(
        db=db,
        model=models.User,
        data=data.model_dump(),
    )


async def create_role(
    db: AsyncSession,
    data: schemas.RoleCreate,
):
    return await create_record(
        db=db,
        model=models.Role,
        data=data.model_dump(),
    )


async def create_permission(
    db: AsyncSession,
    data: schemas.PermissionCreate,
):
    return await create_record(
        db=db,
        model=models.Permission,
        data=data.model_dump(),
    )


async def assign_role_to_user(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    role_id: uuid.UUID,
):
    return await create_record(
        db=db,
        model=models.UserRole,
        data={
            "tenant_id": tenant_id,
            "user_id": user_id,
            "role_id": role_id,
        },
    )


async def create_document(
    db: AsyncSession,
    data: schemas.DocumentCreate,
):
    return await create_record(
        db=db,
        model=models.Document,
        data=data.model_dump(),
    )


async def create_document_extraction(
    db: AsyncSession,
    data: schemas.DocumentExtractionCreate,
):
    return await create_record(
        db=db,
        model=models.DocumentExtraction,
        data=data.model_dump(),
    )


async def create_review_case(
    db: AsyncSession,
    data: schemas.ReviewCaseCreate,
):
    return await create_record(
        db=db,
        model=models.ReviewCase,
        data=data.model_dump(),
    )


async def create_audit_log(
    db: AsyncSession,
    data: schemas.AuditLogCreate,
):
    return await create_record(
        db=db,
        model=models.AuditLog,
        data=data.model_dump(),
    )


async def create_approval(
    db: AsyncSession,
    data: schemas.ApprovalCreate,
):
    return await create_record(
        db=db,
        model=models.Approval,
        data=data.model_dump(),
    )


async def list_tenants(
    db: AsyncSession,
    limit: int = 100,
    offset: int = 0,
):
    query = select(models.Tenant).offset(offset).limit(limit)
    result = await db.execute(query)
    return result.scalars().all()


async def list_organizations(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Organization, tenant_id)


async def list_branches(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Branch, tenant_id)


async def list_users(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.User, tenant_id)


async def list_roles(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Role, tenant_id)


async def list_permissions(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Permission, tenant_id)


async def list_documents(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Document, tenant_id)


async def list_review_cases(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.ReviewCase, tenant_id)


async def list_approvals(
    db: AsyncSession,
    tenant_id: uuid.UUID,
):
    return await list_by_tenant(db, models.Approval, tenant_id)
