import hashlib
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config import settings


UPLOAD_ROOT = Path("storage/uploads")
MAX_STORED_FILENAME_CHARS = 120
MAX_STORED_EXTENSION_CHARS = 16


def clean_filename(filename: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", filename) or "uploaded_file"
    if len(cleaned) <= MAX_STORED_FILENAME_CHARS:
        return cleaned

    suffix = Path(cleaned).suffix
    if len(suffix) > MAX_STORED_EXTENSION_CHARS:
        suffix = ""

    stem = cleaned[:-len(suffix)] if suffix else cleaned
    stem_limit = MAX_STORED_FILENAME_CHARS - len(suffix)
    return f"{stem[:stem_limit]}{suffix}"


def resolve_tenant_storage_path(
    tenant_id: uuid.UUID,
    storage_key: str,
) -> Path:
    tenant_root = (UPLOAD_ROOT / str(tenant_id)).resolve()
    destination = (UPLOAD_ROOT / storage_key).resolve()
    if not destination.is_relative_to(tenant_root):
        raise ValueError("Storage key resolves outside the tenant upload root")
    return destination


def delete_uploaded_file(storage_key: str) -> None:
    upload_root = UPLOAD_ROOT.resolve()
    destination = (UPLOAD_ROOT / storage_key).resolve()
    if not destination.is_relative_to(upload_root):
        raise ValueError("Storage key resolves outside the upload root")
    destination.unlink(missing_ok=True)


async def save_uploaded_file(
    tenant_id: uuid.UUID,
    file: UploadFile,
    max_bytes: int | None = None,
) -> dict:
    tenant_folder = UPLOAD_ROOT / str(tenant_id)
    tenant_folder.mkdir(parents=True, exist_ok=True)

    safe_filename = clean_filename(file.filename or "uploaded_file")
    file_id = uuid.uuid4()
    storage_key = f"{tenant_id}/{file_id}_{safe_filename}"
    destination = UPLOAD_ROOT / storage_key
    size_bytes = 0
    digest = hashlib.sha256()
    size_limit = settings.upload_max_bytes if max_bytes is None else max_bytes

    try:
        with destination.open("xb") as output:
            while chunk := await file.read(settings.upload_chunk_bytes):
                size_bytes += len(chunk)
                if size_bytes > size_limit:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail="Uploaded file exceeds the configured size limit",
                    )
                digest.update(chunk)
                output.write(chunk)

        if size_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Uploaded file must not be empty",
            )
    except BaseException:
        destination.unlink(missing_ok=True)
        raise

    return {
        "original_filename": file.filename or safe_filename,
        "mime_type": file.content_type,
        "storage_key": str(storage_key),
        "file_sha256": digest.hexdigest(),
        "size_bytes": size_bytes,
    }
