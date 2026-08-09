class RecordStatus:
    PENDING = "pending"
    ACTIVE = "active"
    ARCHIVED = "archived"
    SUSPENDED = "suspended"


class ApprovalStatus:
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class ReviewSeverity:
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class EntityType:
    TENANT = "tenant"
    ORGANIZATION = "organization"
    BRANCH = "branch"
    USER = "user"
    ROLE = "role"
    PERMISSION = "permission"
    DOCUMENT = "document"
    DOCUMENT_EXTRACTION = "document_extraction"
    REVIEW_CASE = "review_case"
    AUDIT_LOG = "audit_log"
    APPROVAL = "approval"


class AuditAction:
    CREATE = "create"
    READ = "read"
    UPDATE = "update"
    ARCHIVE = "archive"
    APPROVE = "approve"
    REJECT = "reject"
