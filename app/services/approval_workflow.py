import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, models, schemas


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
    )

    if approval is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval not found",
        )

    approval.approved_by = approved_by
    approval.approval_status = decision
    approval.status = decision
    approval.decision_note = decision_note
    approval.decided_at = datetime.now(timezone.utc)
    approval.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(approval)

    await crud.create_audit_log(
        db=db,
        data=schemas.AuditLogCreate(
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
        ),
    )

    return approval
