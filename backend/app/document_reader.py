from pathlib import Path


SUPPORTED_TEXT_TYPES = {
    "text/plain",
    "text/csv",
}


def detect_document_type(
    filename: str,
    mime_type: str | None = None,
) -> str:
    suffix = Path(filename).suffix.lower()

    if suffix in {".xlsx", ".xls", ".csv"}:
        return "spreadsheet"

    if suffix == ".pdf":
        return "pdf"

    if suffix in {".png", ".jpg", ".jpeg", ".webp"}:
        return "image"

    if mime_type in SUPPORTED_TEXT_TYPES:
        return "text"

    return "unknown"


def should_require_review(
    document_type: str,
) -> bool:
    return document_type in {
        "pdf",
        "image",
        "unknown",
    }
