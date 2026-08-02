"""
Document extraction module.

Provides basic document text extraction without OCR or advanced parsing.
All extracted documents require human review before approval.
"""

import uuid
from dataclasses import dataclass
from typing import Any

from app import storage
MAX_TEXT_PREVIEW_CHARS = 10000


@dataclass
class BasicExtractionResult:
    """Result of basic document extraction."""

    extracted_text: str | None
    extracted_data: dict[str, Any] | None
    extraction_engine: str
    confidence_score: float | None
    error_message: str | None


def extract_basic_document(
    storage_key: str,
    document_type: str,
    tenant_id: uuid.UUID,
) -> BasicExtractionResult:
    """
    Extract basic content from a document without OCR.

    Args:
        storage_key: File path relative to storage root
        document_type: Type of document (text, spreadsheet, pdf, image, unknown)

    Returns:
        BasicExtractionResult with extracted content and metadata

    Note:
        - Text extraction only reads file content as-is
        - Spreadsheet/PDF/Image require human review
        - All results are marked for potential review
    """
    try:
        file_path = storage.resolve_tenant_storage_path(
            tenant_id=tenant_id,
            storage_key=storage_key,
        )
    except ValueError:
        return BasicExtractionResult(
            extracted_text=None,
            extracted_data=None,
            extraction_engine="basic_local_extractor",
            confidence_score=0,
            error_message="Invalid tenant storage key",
        )

    if not file_path.exists():
        return BasicExtractionResult(
            extracted_text=None,
            extracted_data=None,
            extraction_engine="basic_local_extractor",
            confidence_score=0,
            error_message="Stored file not found",
        )

    if document_type == "text":
        try:
            content = file_path.read_text(encoding="utf-8", errors="ignore")
            return BasicExtractionResult(
                extracted_text=content[:MAX_TEXT_PREVIEW_CHARS],
                extracted_data={
                    "mode": "text_preview",
                    "truncated": len(content) > MAX_TEXT_PREVIEW_CHARS,
                    "total_chars": len(content),
                },
                extraction_engine="basic_local_extractor",
                confidence_score=85,
                error_message=None,
            )
        except Exception as e:
            return BasicExtractionResult(
                extracted_text=None,
                extracted_data={"mode": "text_failed"},
                extraction_engine="basic_local_extractor",
                confidence_score=0,
                error_message=f"Text extraction failed: {str(e)}",
            )

    if document_type == "spreadsheet":
        return BasicExtractionResult(
            extracted_text=None,
            extracted_data={
                "mode": "spreadsheet_detected",
                "note": "Spreadsheet extraction not activated yet",
            },
            extraction_engine="basic_local_extractor",
            confidence_score=50,
            error_message="Spreadsheet extraction requires later parser activation",
        )

    # For PDF, Image, and Unknown types
    return BasicExtractionResult(
        extracted_text=None,
        extracted_data={
            "mode": "review_required",
            "document_type": document_type,
        },
        extraction_engine="basic_local_extractor",
        confidence_score=30,
        error_message="Document type requires human review before extraction",
    )
