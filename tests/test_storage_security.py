import hashlib
import tempfile
import unittest
import uuid
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException, UploadFile

from app import extraction, storage


class UploadStorageSecurityTests(unittest.IsolatedAsyncioTestCase):
    def test_storage_key_is_confined_to_authenticated_tenant(self):
        tenant_id = uuid.uuid4()

        with tempfile.TemporaryDirectory() as temp:
            with patch.object(storage, "UPLOAD_ROOT", Path(temp)):
                valid = storage.resolve_tenant_storage_path(
                    tenant_id=tenant_id,
                    storage_key=f"{tenant_id}/evidence.txt",
                )
                self.assertTrue(
                    valid.is_relative_to((Path(temp) / str(tenant_id)).resolve()),
                )

                invalid_keys = (
                    "../../etc/passwd",
                    "/etc/passwd",
                    f"{uuid.uuid4()}/evidence.txt",
                )
                for storage_key in invalid_keys:
                    with self.subTest(storage_key=storage_key):
                        with self.assertRaises(ValueError):
                            storage.resolve_tenant_storage_path(
                                tenant_id=tenant_id,
                                storage_key=storage_key,
                            )

    def test_extractor_rejects_storage_key_outside_tenant_root(self):
        tenant_id = uuid.uuid4()

        with tempfile.TemporaryDirectory() as temp:
            with patch.object(storage, "UPLOAD_ROOT", Path(temp)):
                result = extraction.extract_basic_document(
                    storage_key="../../etc/passwd",
                    document_type="text",
                    tenant_id=tenant_id,
                )

        self.assertIsNone(result.extracted_text)
        self.assertEqual(result.confidence_score, 0)
        self.assertEqual(result.error_message, "Invalid tenant storage key")

    async def test_upload_is_streamed_and_hashed(self):
        tenant_id = uuid.uuid4()
        payload = b"verified-mobile-evidence"

        with tempfile.TemporaryDirectory() as temp:
            upload = UploadFile(
                filename="evidence.bin",
                file=BytesIO(payload),
            )
            with patch.object(storage, "UPLOAD_ROOT", Path(temp)):
                result = await storage.save_uploaded_file(
                    tenant_id=tenant_id,
                    file=upload,
                    max_bytes=len(payload),
                )

            saved = Path(temp) / result["storage_key"]
            self.assertEqual(saved.read_bytes(), payload)
            self.assertEqual(result["size_bytes"], len(payload))
            self.assertEqual(
                result["file_sha256"],
                hashlib.sha256(payload).hexdigest(),
            )

    async def test_oversized_upload_is_rejected_without_partial_file(self):
        tenant_id = uuid.uuid4()

        with tempfile.TemporaryDirectory() as temp:
            upload = UploadFile(
                filename="oversized.bin",
                file=BytesIO(b"too-large"),
            )
            with patch.object(storage, "UPLOAD_ROOT", Path(temp)):
                with self.assertRaises(HTTPException) as raised:
                    await storage.save_uploaded_file(
                        tenant_id=tenant_id,
                        file=upload,
                        max_bytes=4,
                    )

            self.assertEqual(raised.exception.status_code, 413)
            tenant_folder = Path(temp) / str(tenant_id)
            self.assertTrue(tenant_folder.exists())
            self.assertEqual(list(tenant_folder.iterdir()), [])

    async def test_empty_upload_is_rejected_without_partial_file(self):
        tenant_id = uuid.uuid4()

        with tempfile.TemporaryDirectory() as temp:
            upload = UploadFile(
                filename="empty.pdf",
                file=BytesIO(b""),
            )
            with patch.object(storage, "UPLOAD_ROOT", Path(temp)):
                with self.assertRaises(HTTPException) as raised:
                    await storage.save_uploaded_file(
                        tenant_id=tenant_id,
                        file=upload,
                    )

            self.assertEqual(raised.exception.status_code, 422)
            self.assertEqual(
                raised.exception.detail,
                "Uploaded file must not be empty",
            )
            tenant_folder = Path(temp) / str(tenant_id)
            self.assertTrue(tenant_folder.exists())
            self.assertEqual(list(tenant_folder.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
