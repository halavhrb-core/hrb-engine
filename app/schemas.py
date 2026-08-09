import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.identity import normalize_email


def normalize_rbac_code(value: str) -> str:
    normalized = value.strip().lower()
    if not normalized:
        raise ValueError("RBAC code must not be blank")
    return normalized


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
    password: str = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_user_email(cls, value: str) -> str:
        return normalize_email(value)

    model_config = ConfigDict(extra="forbid")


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
    code: str = Field(min_length=1, max_length=128)
    description: str | None = None

    @field_validator("code")
    @classmethod
    def normalize_role_code(cls, value: str) -> str:
        return normalize_rbac_code(value)

    model_config = ConfigDict(extra="forbid")


class RoleRead(RoleCreate):
    id: uuid.UUID
    is_system_role: bool
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PermissionCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    code: str = Field(min_length=1, max_length=128)
    scope: str = Field(min_length=1, max_length=128)
    description: str | None = None

    @field_validator("code")
    @classmethod
    def normalize_permission_code(cls, value: str) -> str:
        return normalize_rbac_code(value)

    @field_validator("scope")
    @classmethod
    def normalize_permission_scope(cls, value: str) -> str:
        return normalize_rbac_code(value)

    model_config = ConfigDict(extra="forbid")


class PermissionRead(PermissionCreate):
    id: uuid.UUID
    is_sensitive: bool
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentRequest(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    original_filename: str
    mime_type: str | None = None
    storage_key: str
    file_sha256: str | None = None
    document_type: str | None = "unknown"

    model_config = ConfigDict(extra="forbid")


class DocumentCreate(DocumentRequest):
    uploaded_by: uuid.UUID | None = None


class DocumentRead(DocumentCreate):
    id: uuid.UUID
    read_status: str
    confidence_score: Decimal | None = None
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentExtractionRequest(BaseModel):
    tenant_id: uuid.UUID
    document_id: uuid.UUID

    model_config = ConfigDict(extra="forbid")


class DocumentExtractionCreate(DocumentExtractionRequest):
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


class ReviewCaseRequest(BaseModel):
    tenant_id: uuid.UUID
    document_id: uuid.UUID | None = None
    assigned_to: uuid.UUID | None = None
    title: str
    reason: str
    priority: str = "normal"
    confidence_score: Decimal | None = None

    model_config = ConfigDict(extra="forbid")


class ReviewCaseCreate(ReviewCaseRequest):
    created_by: uuid.UUID | None = None


class ReviewCaseRead(ReviewCaseCreate):
    id: uuid.UUID
    status: str
    resolved_by: uuid.UUID | None = None
    resolved_at: datetime | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuditLogRequest(BaseModel):
    tenant_id: uuid.UUID
    action: str = Field(min_length=1, max_length=128)
    entity_type: str = Field(min_length=1, max_length=128)
    entity_id: uuid.UUID | None = None
    before_data: dict[str, Any] | None = None
    after_data: dict[str, Any] | None = None
    metadata_json: dict[str, Any] | None = None

    @field_validator("action", "entity_type")
    @classmethod
    def normalize_audit_label(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Audit labels must not be blank")
        return normalized

    model_config = ConfigDict(extra="forbid")


class AuditLogCreate(AuditLogRequest):
    actor_user_id: uuid.UUID | None = None
    request_id: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None


class AuditLogRead(AuditLogCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ApprovalRequest(BaseModel):
    tenant_id: uuid.UUID
    subject_type: str = Field(min_length=1, max_length=64)
    subject_id: uuid.UUID
    approval_type: str = Field(min_length=1, max_length=128)
    reason: str | None = Field(default=None, max_length=2000)

    @field_validator("subject_type", "approval_type")
    @classmethod
    def normalize_approval_code(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not normalized:
            raise ValueError("Approval codes must not be blank")
        return normalized

    model_config = ConfigDict(extra="forbid")


class ApprovalCreate(ApprovalRequest):
    requested_by: uuid.UUID | None = None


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
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_login_email(cls, value: str) -> str:
        return normalize_email(value)

    model_config = ConfigDict(extra="forbid")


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
    decision: Literal["approved", "rejected"]
    decision_note: str | None = Field(default=None, max_length=2000)

    model_config = ConfigDict(extra="forbid")
