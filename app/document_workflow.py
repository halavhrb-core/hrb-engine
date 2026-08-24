import uuid

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, schemas, storage
from app.intake import decide_document_intake


async def upload_document_workflow(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    file: UploadFile,
    uploaded_by: uuid.UUID | None = None,
):
    decision = decide_document_intake(
        filename=file.filename or "uploaded_file",
        mime_type=file.content_type,
    )

    saved_file = await storage.save_uploaded_file(
        tenant_id=tenant_id,
        file=file,
    )

    try:
        document = await crud.create_document(
            db=db,
            data=schemas.DocumentCreate(
                tenant_id=tenant_id,
                uploaded_by=uploaded_by,
                original_filename=saved_file["original_filename"],
                mime_type=saved_file["mime_type"],
                storage_key=saved_file["storage_key"],
                file_sha256=saved_file["file_sha256"],
                document_type=decision.document_type,
            ),
            commit=False,
        )

        if decision.requires_review:
            await crud.create_review_case(
                db=db,
                data=schemas.ReviewCaseCreate(
                    tenant_id=tenant_id,
                    document_id=document.id,
                    created_by=uploaded_by,
                    title="Uploaded document requires review",
                    reason=decision.review_reason or "Document requires human review",
                    priority=decision.review_priority,
                ),
                commit=False,
            )

        await crud.create_audit_log(
            db=db,
            data=schemas.AuditLogCreate(
                tenant_id=tenant_id,
                actor_user_id=uploaded_by,
                action="upload_document",
                entity_type="document",
                entity_id=document.id,
                metadata_json={
                    "document_type": decision.document_type,
                    "storage_key": saved_file["storage_key"],
                    "file_sha256": saved_file["file_sha256"],
                    "size_bytes": saved_file["size_bytes"],
                    "requires_review": decision.requires_review,
                },
            ),
            commit=False,
        )

        await db.commit()
        await db.refresh(document)
    except BaseException:
        await db.rollback()
        storage.delete_uploaded_file(saved_file["storage_key"])
        raise

    return document
