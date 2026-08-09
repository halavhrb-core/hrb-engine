import unittest
import uuid
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import UploadFile

from app import document_workflow


class DocumentUploadCleanupTests(unittest.IsolatedAsyncioTestCase):
    async def test_file_is_deleted_when_document_creation_fails(self):
        tenant_id = uuid.uuid4()
        upload = UploadFile(
            filename="evidence.pdf",
            file=BytesIO(b"verified evidence"),
        )
        saved_file = {
            "original_filename": "evidence.pdf",
            "mime_type": "application/pdf",
            "storage_key": f"{tenant_id}/evidence.pdf",
            "file_sha256": "a" * 64,
            "size_bytes": 17,
        }
        db = AsyncMock()

        with (
            patch.object(
                document_workflow.storage,
                "save_uploaded_file",
                new=AsyncMock(return_value=saved_file),
            ),
            patch.object(
                document_workflow.crud,
                "create_document",
                new=AsyncMock(side_effect=RuntimeError("database unavailable")),
            ),
            patch.object(
                document_workflow.storage,
                "delete_uploaded_file",
            ) as delete_uploaded_file,
        ):
            with self.assertRaisesRegex(RuntimeError, "database unavailable"):
                await document_workflow.upload_document_workflow(
                    db=db,
                    tenant_id=tenant_id,
                    file=upload,
                )

        db.rollback.assert_awaited_once()
        db.commit.assert_not_awaited()
        delete_uploaded_file.assert_called_once_with(saved_file["storage_key"])

    async def test_document_review_and_audit_use_one_commit(self):
        tenant_id = uuid.uuid4()
        actor_user_id = uuid.uuid4()
        document = SimpleNamespace(id=uuid.uuid4())
        upload = UploadFile(
            filename="evidence.pdf",
            file=BytesIO(b"verified evidence"),
        )
        saved_file = {
            "original_filename": "evidence.pdf",
            "mime_type": "application/pdf",
            "storage_key": f"{tenant_id}/evidence.pdf",
            "file_sha256": "a" * 64,
            "size_bytes": 17,
        }
        decision = SimpleNamespace(
            document_type="evidence",
            requires_review=True,
            review_reason="Manual verification required",
            review_priority="high",
        )
        db = AsyncMock()

        with (
            patch.object(
                document_workflow,
                "decide_document_intake",
                return_value=decision,
            ),
            patch.object(
                document_workflow.storage,
                "save_uploaded_file",
                new=AsyncMock(return_value=saved_file),
            ),
            patch.object(
                document_workflow.crud,
                "create_document",
                new=AsyncMock(return_value=document),
            ) as create_document,
            patch.object(
                document_workflow.crud,
                "create_review_case",
                new=AsyncMock(),
            ) as create_review_case,
            patch.object(
                document_workflow.crud,
                "create_audit_log",
                new=AsyncMock(),
            ) as create_audit_log,
            patch.object(
                document_workflow.storage,
                "delete_uploaded_file",
            ) as delete_uploaded_file,
        ):
            result = await document_workflow.upload_document_workflow(
                db=db,
                tenant_id=tenant_id,
                file=upload,
                uploaded_by=actor_user_id,
            )

        self.assertIs(result, document)
        self.assertFalse(create_document.await_args.kwargs["commit"])
        self.assertFalse(create_review_case.await_args.kwargs["commit"])
        self.assertFalse(create_audit_log.await_args.kwargs["commit"])
        self.assertEqual(
            create_document.await_args.kwargs["data"].uploaded_by,
            actor_user_id,
        )
        self.assertEqual(
            create_review_case.await_args.kwargs["data"].created_by,
            actor_user_id,
        )
        self.assertEqual(
            create_audit_log.await_args.kwargs["data"].actor_user_id,
            actor_user_id,
        )
        db.commit.assert_awaited_once()
        db.refresh.assert_awaited_once_with(document)
        db.rollback.assert_not_awaited()
        delete_uploaded_file.assert_not_called()


if __name__ == "__main__":
    unittest.main()
