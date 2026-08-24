from fastapi import HTTPException, status

OWNER_PERMISSION = "*"


def has_permission(
    user_permissions: list[str],
    required_permission: str,
) -> bool:
    return (
        OWNER_PERMISSION in user_permissions or required_permission in user_permissions
    )


def require_permission(
    user_permissions: list[str],
    required_permission: str,
) -> None:
    if not has_permission(user_permissions, required_permission):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied",
        )


class Permissions:
    TENANT_READ = "tenant:read"
    TENANT_CREATE = "tenant:create"

    ORGANIZATION_READ = "organization:read"
    ORGANIZATION_CREATE = "organization:create"

    BRANCH_READ = "branch:read"
    BRANCH_CREATE = "branch:create"

    USER_READ = "user:read"
    USER_CREATE = "user:create"

    ROLE_READ = "role:read"
    ROLE_CREATE = "role:create"

    PERMISSION_READ = "permission:read"
    PERMISSION_CREATE = "permission:create"

    DOCUMENT_READ = "document:read"
    DOCUMENT_CREATE = "document:create"

    REVIEW_CASE_READ = "review_case:read"
    REVIEW_CASE_CREATE = "review_case:create"

    APPROVAL_READ = "approval:read"
    APPROVAL_CREATE = "approval:create"

    AUDIT_LOG_CREATE = "audit_log:create"
