import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict


class TenantCreate(BaseModel):
    name: str
    legal_name: str | None = None
    country_code: str = "SA"


class TenantRead(TenantCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OrganizationCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    legal_name: str | None = None
    tax_number: str | None = None
    commercial_register: str | None = None


class OrganizationRead(OrganizationCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BranchCreate(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    city: str | None = None


class BranchRead(BranchCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserCreate(BaseModel):
    tenant_id: uuid.UUID
    email: str
    full_name: str
    password_hash: str | None = None
    is_owner: bool = False


class UserRead(UserCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoleCreate(BaseModel):
    tenant_id: uuid.UUID
    name: str
    description: str | None = None


class RoleRead(RoleCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PermissionCreate(BaseModel):
    tenant_id: uuid.UUID
    code: str
    description: str | None = None


class PermissionRead(PermissionCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentCreate(BaseModel):
    tenant_id: uuid.UUID
    organization_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    file_name: str
    file_type: str
    storage_path: str | None = None


class DocumentRead(DocumentCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentExtractionCreate(BaseModel):
    tenant_id: uuid.UUID
    document_id: uuid.UUID
    extracted_data: dict[str, Any] = {}
    confidence_score: Decimal | None = None


class DocumentExtractionRead(DocumentExtractionCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ReviewCaseCreate(BaseModel):
    tenant_id: uuid.UUID
    subject_type: str
    subject_id: uuid.UUID
    reason: str
    severity: str = "medium"


class ReviewCaseRead(ReviewCaseCreate):
    id: uuid.UUID
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuditLogCreate(BaseModel):
    tenant_id: uuid.UUID
    actor_user_id: uuid.UUID | None = None
    action: str
    entity_type: str
    entity_id: uuid.UUID | None = None
    metadata_json: dict[str, Any] = {}


class AuditLogRead(AuditLogCreate):
    id: uuid.UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ApprovalCreate(BaseModel):
    tenant_id: uuid.UUID
    requested_by: uuid.UUID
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
