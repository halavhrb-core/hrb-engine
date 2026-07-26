from dataclasses import dataclass

from app.services.document_reader import detect_document_type, should_require_review


@dataclass
class DocumentIntakeDecision:
    document_type: str
    requires_review: bool
    review_priority: str
    review_reason: str | None


def decide_document_intake(
    filename: str,
    mime_type: str | None = None,
) -> DocumentIntakeDecision:
    document_type = detect_document_type(
        filename=filename,
        mime_type=mime_type,
    )

    requires_review = should_require_review(document_type)

    if requires_review:
        return DocumentIntakeDecision(
            document_type=document_type,
            requires_review=True,
            review_priority="high",
            review_reason=(
                f"Document type '{document_type}' requires human review "
                "before extraction or approval"
            ),
        )

    return DocumentIntakeDecision(
        document_type=document_type,
        requires_review=False,
        review_priority="normal",
        review_reason=None,
    )
