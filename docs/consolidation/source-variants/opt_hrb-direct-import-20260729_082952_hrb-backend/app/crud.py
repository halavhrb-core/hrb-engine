import uuid
from typing import Type

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status

from app import models, schemas
from app.security import get_password_hash


APPROVAL_SUBJECT_MODELS = {
    "organization": models.Organization,
    "branch": models.Branch,
    "user": models.User,
    "document": models.Document,
    "review_case": models.ReviewCase,
}


async def get_by_id(
    db: AsyncSession,
    model: Type,
    record_id: uuid.UUID,
    tenant_id: uuid.UUID | None = None,
    for_update: bool = False,
):
    query = select(model).where(model.id == record_id)

    if tenant_id is not None and hasattr(model, "tenant_id"):
        query = query.where(model.tenant_id == tenant_id)

    if for_update:
        query = query.with_for_update()

    result = await db.execute(query)
    return result.scalar_one_or_none()


async def list_by_tenant(
    db: AsyncSession,
    model: Type,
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
    model: Type,
    data: dict,
    commit: bool = True,
):
    record = model(**data)
    db.add(record)
    if commit:
        await db.commit()
        await db.refresh(record)
    else:
        await db.flush()
    return record


async def archive_record(
    db: AsyncSession,
    model: Type,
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
    archive_timestamp = models.utc_now()
    record.archived_at = archive_timestamp
    record.updated_at = archive_timestamp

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


async def _require_tenant_record(
    db: AsyncSession,
    model: Type,
    record_id: uuid.UUID,
    tenant_id: uuid.UUID,
    label: str,
    for_update: bool = False,
):
    record = await get_by_id(
        db=db,
        model=model,
        record_id=record_id,
        tenant_id=tenant_id,
        for_update=for_update,
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{label} does not belong to the requested tenant",
        )
    return record


async def create_organization(
    db: AsyncSession,
    data: schemas.OrganizationCreate,
):
    tenant = await get_by_id(db, models.Tenant, data.tenant_id)
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tenant does not exist",
        )

    return await create_record(
        db=db,
        model=models.Organization,
        data=data.model_dump(),
    )


async def create_branch(
    db: AsyncSession,
    data: schemas.BranchCreate,
):
    await _require_tenant_record(
        db,
        models.Organization,
        data.organization_id,
        data.tenant_id,
        "Organization",
    )

    return await create_record(
        db=db,
        model=models.Branch,
        data=data.model_dump(),
    )


async def create_user(
    db: AsyncSession,
    data: schemas.UserCreate,
):
    tenant = await get_by_id(
        db,
        models.Tenant,
        data.tenant_id,
        for_update=True,
    )
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tenant does not exist",
        )

    existing_user_query = select(models.User).where(
        models.User.tenant_id == data.tenant_id,
        models.User.email == data.email,
    )
    existing_user_result = await db.execute(existing_user_query)
    if existing_user_result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User email already exists for tenant",
        )

    organization = None
    if data.organization_id is not None:
        organization = await _require_tenant_record(
            db,
            models.Organization,
            data.organization_id,
            data.tenant_id,
            "Organization",
        )

    if data.branch_id is not None:
        branch = await _require_tenant_record(
            db,
            models.Branch,
            data.branch_id,
            data.tenant_id,
            "Branch",
        )
        if organization is None or branch.organization_id != organization.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Branch does not belong to the requested organization",
            )

    payload = data.model_dump()
    password = payload.pop("password")
    payload["password_hash"] = get_password_hash(password)
    payload["is_owner"] = False
    payload["mfa_enabled"] = False

    return await create_record(
        db=db,
        model=models.User,
        data=payload,
    )


async def create_role(
    db: AsyncSession,
    data: schemas.RoleCreate,
):
    tenant = await get_by_id(
        db,
        models.Tenant,
        data.tenant_id,
        for_update=True,
    )
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tenant does not exist",
        )

    existing_query = select(models.Role).where(
        models.Role.tenant_id == data.tenant_id,
        models.Role.code == data.code,
    )
    existing_result = await db.execute(existing_query)
    if existing_result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Role code already exists for tenant",
        )

    return await create_record(
        db=db,
        model=models.Role,
        data=data.model_dump(),
    )


async def create_permission(
    db: AsyncSession,
    data: schemas.PermissionCreate,
):
    tenant = await get_by_id(
        db,
        models.Tenant,
        data.tenant_id,
        for_update=True,
    )
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tenant does not exist",
        )

    existing_query = select(models.Permission).where(
        models.Permission.tenant_id == data.tenant_id,
        models.Permission.code == data.code,
    )
    existing_result = await db.execute(existing_query)
    if existing_result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Permission code already exists for tenant",
        )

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
    user = await _require_tenant_record(
        db,
        models.User,
        user_id,
        tenant_id,
        "User",
        for_update=True,
    )
    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="User is not active",
        )

    role = await _require_tenant_record(
        db,
        models.Role,
        role_id,
        tenant_id,
        "Role",
        for_update=True,
    )
    if role.status != "active":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Role is not active",
        )

    existing_query = select(models.UserRole).where(
        models.UserRole.tenant_id == tenant_id,
        models.UserRole.user_id == user_id,
        models.UserRole.role_id == role_id,
        models.UserRole.status == "active",
    )
    existing_result = await db.execute(existing_query)
    if existing_result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Active role assignment already exists",
        )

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
    commit: bool = True,
):
    tenant = await get_by_id(db, models.Tenant, data.tenant_id)
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tenant does not exist",
        )

    organization = None
    if data.organization_id is not None:
        organization = await _require_tenant_record(
            db,
            models.Organization,
            data.organization_id,
            data.tenant_id,
            "Organization",
        )

    if data.branch_id is not None:
        branch = await _require_tenant_record(
            db,
            models.Branch,
            data.branch_id,
            data.tenant_id,
            "Branch",
        )
        if (
            organization is not None
            and branch.organization_id != organization.id
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Branch does not belong to the requested organization",
            )

    if data.uploaded_by is not None:
        await _require_tenant_record(
            db,
            models.User,
            data.uploaded_by,
            data.tenant_id,
            "Uploader",
        )

    return await create_record(
        db=db,
        model=models.Document,
        data=data.model_dump(),
        commit=commit,
    )


async def create_document_extraction(
    db: AsyncSession,
    data: schemas.DocumentExtractionCreate,
):
    await _require_tenant_record(
        db,
        models.Document,
        data.document_id,
        data.tenant_id,
        "Document",
    )

    return await create_record(
        db=db,
        model=models.DocumentExtraction,
        data=data.model_dump(),
    )


async def create_review_case(
    db: AsyncSession,
    data: schemas.ReviewCaseCreate,
    commit: bool = True,
):
    if data.document_id is not None:
        await _require_tenant_record(
            db,
            models.Document,
            data.document_id,
            data.tenant_id,
            "Document",
        )

    if data.assigned_to is not None:
        await _require_tenant_record(
            db,
            models.User,
            data.assigned_to,
            data.tenant_id,
            "Assigned user",
        )

    if data.created_by is not None:
        await _require_tenant_record(
            db,
            models.User,
            data.created_by,
            data.tenant_id,
            "Creating user",
        )

    return await create_record(
        db=db,
        model=models.ReviewCase,
        data=data.model_dump(),
        commit=commit,
    )


async def create_audit_log(
    db: AsyncSession,
    data: schemas.AuditLogCreate,
    commit: bool = True,
):
    if data.actor_user_id is not None:
        await _require_tenant_record(
            db,
            models.User,
            data.actor_user_id,
            data.tenant_id,
            "Audit actor",
        )

    return await create_record(
        db=db,
        model=models.AuditLog,
        data=data.model_dump(),
        commit=commit,
    )


async def create_approval(
    db: AsyncSession,
    data: schemas.ApprovalCreate,
):
    if data.requested_by is not None:
        await _require_tenant_record(
            db,
            models.User,
            data.requested_by,
            data.tenant_id,
            "Approval requester",
        )

    subject_type = data.subject_type.strip().lower()
    subject_model = APPROVAL_SUBJECT_MODELS.get(subject_type)
    if subject_model is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported approval subject type",
        )

    await _require_tenant_record(
        db,
        subject_model,
        data.subject_id,
        data.tenant_id,
        "Approval subject",
    )

    payload = data.model_dump()
    payload["subject_type"] = subject_type
    return await create_record(
        db=db,
        model=models.Approval,
        data=payload,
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