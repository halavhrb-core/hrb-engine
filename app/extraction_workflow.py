"""
Document extraction workflow.

Orchestrates the extraction process:
1. Retrieves document from DB
2. Runs extraction engine
3. Creates extraction record
4. Creates review case if needed
5. Logs audit trail
"""

import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, models, schemas
from app.extraction import extract_basic_document
from app.risk import requires_review


async def run_document_extraction_workflow(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    document_id: uuid.UUID,
    actor_user_id: uuid.UUID | None = None,
) -> models.DocumentExtraction:
    """
    Run complete document extraction workflow.

    Args:
        db: Database session
        tenant_id: Tenant UUID
        document_id: Document to extract

    Returns:
        DocumentExtraction model instance

    Raises:
        HTTPException: If document not found

    Process:
        1. Fetch document (with tenant check)
        2. Extract basic content
        3. Create extraction record
        4. Create review case if confidence is low
        5. Create audit log entry
    """
    # Step 1: Fetch document with tenant isolation
    document = await crud.get_by_id(
        db=db,
        model=models.Document,
        record_id=document_id,
        tenant_id=tenant_id,
    )

    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )

    # Step 2: Run extraction engine
    result = extract_basic_document(
        storage_key=document.storage_key,
        document_type=document.document_type or "unknown",
        tenant_id=tenant_id,
    )

    # Step 3: Convert confidence score for DB storage
    confidence_score = (
        Decimal(str(result.confidence_score))
        if result.confidence_score is not None
        else None
    )

    # Step 4: Create extraction record
    extraction = await crud.create_document_extraction(
        db=db,
        data=schemas.DocumentExtractionCreate(
            tenant_id=tenant_id,
            document_id=document_id,
            extracted_text=result.extracted_text,
            extracted_data=result.extracted_data,
            extraction_engine=result.extraction_engine,
            confidence_score=confidence_score,
            error_message=result.error_message,
        ),
    )

    # Step 5: Create review case if low confidence
    score_as_float = float(confidence_score) if confidence_score is not None else None

    if requires_review(score_as_float):
        await crud.create_review_case(
            db=db,
            data=schemas.ReviewCaseCreate(
                tenant_id=tenant_id,
                document_id=document_id,
                created_by=actor_user_id,
                title="Document extraction requires review",
                reason=result.error_message
                or "Low confidence extraction requires human review",
                priority="high",
                confidence_score=confidence_score,
            ),
        )

    # Step 6: Create audit log
    await crud.create_audit_log(
        db=db,
        data=schemas.AuditLogCreate(
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            action="extract_document",
            entity_type="document",
            entity_id=document_id,
            metadata_json={
                "document_type": document.document_type,
                "extraction_engine": result.extraction_engine,
                "confidence_score": float(result.confidence_score)
                if result.confidence_score is not None
                else None,
                "requires_review": requires_review(score_as_float),
            },
        ),
    )

    return extraction
