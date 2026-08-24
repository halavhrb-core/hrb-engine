import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app import auth, crud, schemas, storage
from app.approval_workflow import decide_approval_workflow
from app.database import get_db
from app.document_workflow import upload_document_workflow
from app.extraction_workflow import run_document_extraction_workflow
from app.guards import enforce_tenant_scope, require_owner, require_same_tenant

router = APIRouter()

auth_router = APIRouter(prefix="/api/v1", tags=["Authentication"])

core_router = APIRouter(
    prefix="/api/v1",
    tags=["Core MVP"],
    dependencies=[Depends(require_owner)],
)


@auth_router.post("/auth/login", response_model=schemas.TokenResponse)
async def login(
    data: schemas.LoginRequest,
    db: AsyncSession = Depends(get_db),
):
    token = await auth.authenticate_user(
        db=db,
        tenant_id=data.tenant_id,
        email=data.email,
        password=data.password,
    )

    if token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # "bearer" is the OAuth token-scheme label, not a credential.
    return schemas.TokenResponse(access_token=token, token_type="bearer")  # nosec B106


@core_router.post("/tenants", response_model=schemas.TenantRead)
async def create_tenant(
    data: schemas.TenantCreate,
    db: AsyncSession = Depends(get_db),
):
    return await crud.create_tenant(db=db, data=data)


@core_router.get("/tenants", response_model=list[schemas.TenantRead])
async def list_tenants(
    db: AsyncSession = Depends(get_db),
):
    return await crud.list_tenants(db=db)


@core_router.post("/organizations", response_model=schemas.OrganizationRead)
async def create_organization(
    data: schemas.OrganizationCreate,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    return await crud.create_organization(db=db, data=data)


@core_router.get(
    "/tenants/{tenant_id}/organizations",
    response_model=list[schemas.OrganizationRead],
)
async def list_organizations(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_organizations(db=db, tenant_id=tenant_id)


@core_router.post("/branches", response_model=schemas.BranchRead)
async def create_branch(
    data: schemas.BranchCreate,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    return await crud.create_branch(db=db, data=data)


@core_router.get(
    "/tenants/{tenant_id}/branches",
    response_model=list[schemas.BranchRead],
)
async def list_branches(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_branches(db=db, tenant_id=tenant_id)


@core_router.post("/users", response_model=schemas.UserRead)
async def create_user(
    data: schemas.UserCreate,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    return await crud.create_user(db=db, data=data)


@core_router.get(
    "/tenants/{tenant_id}/users",
    response_model=list[schemas.UserRead],
)
async def list_users(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_users(db=db, tenant_id=tenant_id)


@core_router.post("/roles", response_model=schemas.RoleRead)
async def create_role(
    data: schemas.RoleCreate,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    return await crud.create_role(db=db, data=data)


@core_router.get(
    "/tenants/{tenant_id}/roles",
    response_model=list[schemas.RoleRead],
)
async def list_roles(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_roles(db=db, tenant_id=tenant_id)


@core_router.post("/permissions", response_model=schemas.PermissionRead)
async def create_permission(
    data: schemas.PermissionCreate,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    return await crud.create_permission(db=db, data=data)


@core_router.get(
    "/tenants/{tenant_id}/permissions",
    response_model=list[schemas.PermissionRead],
)
async def list_permissions(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_permissions(db=db, tenant_id=tenant_id)


@core_router.post("/documents", response_model=schemas.DocumentRead)
async def create_document(
    data: schemas.DocumentRequest,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    try:
        storage.resolve_tenant_storage_path(
            tenant_id=data.tenant_id,
            storage_key=data.storage_key,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid tenant storage key",
        ) from exc
    uploader_user_id = uuid.UUID(str(owner_payload["sub"]))
    canonical_data = schemas.DocumentCreate(
        **data.model_dump(),
        uploaded_by=uploader_user_id,
    )
    return await crud.create_document(db=db, data=canonical_data)


@core_router.post("/documents/upload", response_model=schemas.DocumentRead)
async def upload_document(
    tenant_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    uploader_user_id = uuid.UUID(str(owner_payload["sub"]))
    return await upload_document_workflow(
        db=db,
        tenant_id=tenant_id,
        file=file,
        uploaded_by=uploader_user_id,
    )


@core_router.post(
    "/documents/{document_id}/extract",
    response_model=schemas.DocumentExtractionRead,
)
async def extract_document(
    tenant_id: uuid.UUID,
    document_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    actor_user_id = uuid.UUID(str(owner_payload["sub"]))
    return await run_document_extraction_workflow(
        db=db,
        tenant_id=tenant_id,
        document_id=document_id,
        actor_user_id=actor_user_id,
    )


@core_router.get(
    "/tenants/{tenant_id}/documents",
    response_model=list[schemas.DocumentRead],
)
async def list_documents(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_documents(db=db, tenant_id=tenant_id)


@core_router.post(
    "/document-extractions",
    response_model=schemas.DocumentExtractionRead,
)
async def create_document_extraction(
    data: schemas.DocumentExtractionRequest,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    actor_user_id = uuid.UUID(str(owner_payload["sub"]))
    return await run_document_extraction_workflow(
        db=db,
        tenant_id=data.tenant_id,
        document_id=data.document_id,
        actor_user_id=actor_user_id,
    )


@core_router.post("/review-cases", response_model=schemas.ReviewCaseRead)
async def create_review_case(
    data: schemas.ReviewCaseRequest,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    creator_user_id = uuid.UUID(str(owner_payload["sub"]))
    canonical_data = schemas.ReviewCaseCreate(
        **data.model_dump(),
        created_by=creator_user_id,
    )
    return await crud.create_review_case(db=db, data=canonical_data)


@core_router.get(
    "/tenants/{tenant_id}/review-cases",
    response_model=list[schemas.ReviewCaseRead],
)
async def list_review_cases(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_review_cases(db=db, tenant_id=tenant_id)


@core_router.post("/audit-logs", response_model=schemas.AuditLogRead)
async def create_audit_log(
    data: schemas.AuditLogRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    actor_user_id = uuid.UUID(str(owner_payload["sub"]))
    canonical_data = schemas.AuditLogCreate(
        **data.model_dump(),
        actor_user_id=actor_user_id,
        request_id=str(uuid.uuid4()),
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return await crud.create_audit_log(db=db, data=canonical_data)


@core_router.post("/approvals", response_model=schemas.ApprovalRead)
async def create_approval(
    data: schemas.ApprovalRequest,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    requester_user_id = uuid.UUID(str(owner_payload["sub"]))
    canonical_data = schemas.ApprovalCreate(
        **data.model_dump(),
        requested_by=requester_user_id,
    )
    return await crud.create_approval(db=db, data=canonical_data)


@core_router.post("/approvals/decision", response_model=schemas.ApprovalRead)
async def decide_approval(
    data: schemas.ApprovalDecisionRequest,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
    owner_payload: dict = Depends(require_owner),
):
    enforce_tenant_scope(data.tenant_id, authorized_tenant_id)
    approver_user_id = uuid.UUID(str(owner_payload["sub"]))
    return await decide_approval_workflow(
        db=db,
        tenant_id=data.tenant_id,
        approval_id=data.approval_id,
        approved_by=approver_user_id,
        decision=data.decision,
        decision_note=data.decision_note,
    )


@core_router.get(
    "/tenants/{tenant_id}/approvals",
    response_model=list[schemas.ApprovalRead],
)
async def list_approvals(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    authorized_tenant_id: uuid.UUID = Depends(require_same_tenant),
):
    enforce_tenant_scope(tenant_id, authorized_tenant_id)
    return await crud.list_approvals(db=db, tenant_id=tenant_id)


router.include_router(auth_router)
router.include_router(core_router)
