import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, schemas
from app.services.risk import requires_review


async def register_document_extraction(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    document_id: uuid.UUID,
    extracted_data: dict[str, Any] | None = None,
    extracted_text: str | None = None,
    extraction_engine: str | None = None,
    confidence_score: Decimal | None = None,
    error_message: str | None = None,
):
    extraction = await crud.create_document_extraction(
        db=db,
        data=schemas.DocumentExtractionCreate(
            tenant_id=tenant_id,
            document_id=document_id,
            extracted_text=extracted_text,
            extracted_data=extracted_data,
            extraction_engine=extraction_engine,
            confidence_score=confidence_score,
            error_message=error_message,
        ),
    )

    score_as_float = float(confidence_score) if confidence_score is not None else None

    if requires_review(score_as_float):
        await crud.create_review_case(
            db=db,
            data=schemas.ReviewCaseCreate(
                tenant_id=tenant_id,
                document_id=document_id,
                title="Document extraction requires review",
                reason="Low confidence document extraction requires human review",
                priority="high",
                confidence_score=confidence_score,
            ),
        )

    return extraction
