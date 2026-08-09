import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict


class TenantCreate(BaseModel):
    name: str
    legal_name: str | None = None
    country_code: str | None = "SA"


class TenantRead(TenantCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OrganizationCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    legal_name: str | None = None
    commercial_registration: str | None = None
    tax_number: str | None = None


class OrganizationRead(OrganizationCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BranchCreate(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    code: str | None = None
    city: str | None = None
    address: str | None = None


class BranchRead(BranchCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserCreate(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    full_name: str
    email: str
    password_hash: str
    is_owner: bool = False
    mfa_enabled: bool = False


class UserRead(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    organization_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    full_name: str
    email: str
    is_owner: bool
    mfa_enabled: bool
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoleCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    code: str
    description: str | None = None
    is_system_role: bool = False


class RoleRead(RoleCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PermissionCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    code: str
    scope: str
    description: str | None = None
    is_sensitive: bool = False


class PermissionRead(PermissionCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentCreate(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    uploaded_by: uuid.UUID | None = None
    original_filename: str
    mime_type: str | None = None
    storage_key: str
    file_sha256: str | None = None
    document_type: str | None = "unknown"


class DocumentRead(DocumentCreate):
    id: uuid.UUID
    read_status: str
    confidence_score: Decimal | None = None
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentExtractionCreate(BaseModel):
    tenant_id: uuid.UUID
    document_id: uuid.UUID
    extracted_text: str | None = None
    extracted_data: dict[str, Any] | None = None
    extraction_engine: str | None = None
    confidence_score: Decimal | None = None
    error_message: str | None = None


class DocumentExtractionRead(DocumentExtractionCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ReviewCaseCreate(BaseModel):
    tenant_id: uuid.UUID
    document_id: uuid.UUID | None = None
    assigned_to: uuid.UUID | None = None
    title: str
    reason: str
    priority: str = "normal"
    confidence_score: Decimal | None = None
    created_by: uuid.UUID | None = None


class ReviewCaseRead(ReviewCaseCreate):
    id: uuid.UUID
    status: str
    resolved_by: uuid.UUID | None = None
    resolved_at: datetime | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuditLogCreate(BaseModel):
    tenant_id: uuid.UUID
    actor_user_id: uuid.UUID | None = None
    action: str
    entity_type: str
    entity_id: uuid.UUID | None = None
    request_id: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    before_data: dict[str, Any] | None = None
    after_data: dict[str, Any] | None = None
    metadata_json: dict[str, Any] | None = None


class AuditLogRead(AuditLogCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ApprovalCreate(BaseModel):
    tenant_id: uuid.UUID
    requested_by: uuid.UUID | None = None
    subject_type: str
    subject_id: uuid.UUID
    approval_type: str
    reason: str | None = None


class ApprovalRead(ApprovalCreate):
    id: uuid.UUID
    approved_by: uuid.UUID | None = None
    decision_note: str | None = None
    approval_status: str
    status: str
    requested_at: datetime
    decided_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class LoginRequest(BaseModel):
    tenant_id: uuid.UUID
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: str
    tenant_id: str | None = None
    email: str | None = None
    is_owner: bool | None = None
    exp: int | None = None
class ApprovalDecisionRequest(BaseModel):
    tenant_id: uuid.UUID
    approval_id: uuid.UUID
    approved_by: uuid.UUID
    decision: str
    decision_note: str | None = None
