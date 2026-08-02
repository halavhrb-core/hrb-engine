import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, models


async def decide_approval_workflow(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    approval_id: uuid.UUID,
    approved_by: uuid.UUID,
    decision: str,
    decision_note: str | None = None,
):
    if decision not in {"approved", "rejected"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decision must be approved or rejected",
        )

    approval = await crud.get_by_id(
        db=db,
        model=models.Approval,
        record_id=approval_id,
        tenant_id=tenant_id,
        for_update=True,
    )

    if approval is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval not found",
        )

    if approval.approval_status != "pending" or approval.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approval has already been decided",
        )

    approver = await crud.get_by_id(
        db=db,
        model=models.User,
        record_id=approved_by,
        tenant_id=tenant_id,
    )
    if approver is None or approver.status != "active":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Approver does not belong to the tenant or is inactive",
        )

    decided_at = datetime.now(timezone.utc)
    approval.approved_by = approved_by
    approval.approval_status = decision
    approval.status = decision
    approval.decision_note = decision_note
    approval.decided_at = decided_at
    approval.updated_at = decided_at

    audit_log = models.AuditLog(
        tenant_id=tenant_id,
        actor_user_id=approved_by,
        action=f"approval_{decision}",
        entity_type="approval",
        entity_id=approval.id,
        metadata_json={
            "approval_id": str(approval.id),
            "decision": decision,
            "decision_note": decision_note,
            "subject_type": approval.subject_type,
            "subject_id": str(approval.subject_id),
        },
    )
    db.add(audit_log)

    # Persist the decision and its audit evidence in one transaction.
    await db.commit()
    await db.refresh(approval)

    return approval
