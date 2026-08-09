import hashlib
import re
import uuid
from pathlib import Path

from fastapi import UploadFile


UPLOAD_ROOT = Path("storage/uploads")


def clean_filename(filename: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", filename)
    return cleaned or "uploaded_file"


async def save_uploaded_file(
    tenant_id: uuid.UUID,
    file: UploadFile,
) -> dict:
    tenant_folder = UPLOAD_ROOT / str(tenant_id)
    tenant_folder.mkdir(parents=True, exist_ok=True)

    safe_filename = clean_filename(file.filename or "uploaded_file")
    file_id = uuid.uuid4()
    storage_key = f"{tenant_id}/{file_id}_{safe_filename}"
    destination = UPLOAD_ROOT / storage_key

    content = await file.read()
    file_sha256 = hashlib.sha256(content).hexdigest()

    destination.write_bytes(content)

    return {
        "original_filename": file.filename or safe_filename,
        "mime_type": file.content_type,
        "storage_key": str(storage_key),
        "file_sha256": file_sha256,
        "size_bytes": len(content),
    }
