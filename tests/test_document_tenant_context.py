import uuid
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

from app import schemas
from app.guards import enforce_tenant_scope, require_same_tenant
from app.routers import (
    create_document,
    create_document_extraction,
    list_documents,
    upload_document,
)


class TenantGuardTests(IsolatedAsyncioTestCase):
    async def test_owner_cannot_bypass_tenant_claim(self):
        requested_tenant_id = uuid.uuid4()
        token_tenant_id = uuid.uuid4()

        with self.assertRaises(HTTPException) as exc:
            await require_same_tenant(
                tenant_id=requested_tenant_id,
                payload={
                    "tenant_id": str(token_tenant_id),
                    "is_owner": True,
                },
            )

        self.assertEqual(exc.exception.status_code, 403)
        self.assertEqual(exc.exception.detail, "Tenant access denied")

    async def test_matching_tenant_claim_is_authorized(self):
        tenant_id = uuid.uuid4()

        authorized_tenant_id = await require_same_tenant(
            tenant_id=tenant_id,
            payload={"tenant_id": str(tenant_id), "is_owner": True},
        )

        self.assertEqual(authorized_tenant_id, tenant_id)


class DocumentTenantContextTests(IsolatedAsyncioTestCase):
    async def test_create_document_rejects_body_tenant_mismatch_before_write(self):
        requested_tenant_id = uuid.uuid4()
        authorized_tenant_id = uuid.uuid4()
        data = SimpleNamespace(tenant_id=requested_tenant_id)

        with (
            patch(
                "app.routers.crud.create_document",
                new_callable=AsyncMock,
            ) as create_mock,
            self.assertRaises(HTTPException) as exc,
        ):
            await create_document(
                data=data,
                db=object(),
                authorized_tenant_id=authorized_tenant_id,
            )

        self.assertEqual(exc.exception.status_code, 403)
        create_mock.assert_not_awaited()

    async def test_create_document_rejects_cross_tenant_storage_key(self):
        tenant_id = uuid.uuid4()
        data = schemas.DocumentRequest(
            tenant_id=tenant_id,
            original_filename="forged.txt",
            storage_key=f"{uuid.uuid4()}/forged.txt",
            document_type="text",
        )

        with (
            patch(
                "app.routers.crud.create_document",
                new_callable=AsyncMock,
            ) as create_mock,
            self.assertRaises(HTTPException) as exc,
        ):
            await create_document(
                data=data,
                db=object(),
                authorized_tenant_id=tenant_id,
            )

        self.assertEqual(exc.exception.status_code, 422)
        self.assertEqual(exc.exception.detail, "Invalid tenant storage key")
        create_mock.assert_not_awaited()

    async def test_upload_request_uses_authenticated_identity(self):
        tenant_id = uuid.uuid4()
        actor_user_id = uuid.uuid4()
        db = object()
        file = object()
        expected = object()

        with patch(
            "app.routers.upload_document_workflow",
            new_callable=AsyncMock,
            return_value=expected,
        ) as workflow_mock:
            result = await upload_document(
                tenant_id=tenant_id,
                file=file,
                db=db,
                authorized_tenant_id=tenant_id,
                owner_payload={"sub": str(actor_user_id)},
            )

        self.assertIs(result, expected)
        workflow_mock.assert_awaited_once_with(
            db=db,
            tenant_id=tenant_id,
            file=file,
            uploaded_by=actor_user_id,
        )

    def test_extraction_request_rejects_forged_results(self):
        payload = {
            "tenant_id": uuid.uuid4(),
            "document_id": uuid.uuid4(),
        }
        forged_fields = {
            "extracted_text": "forged",
            "extracted_data": {"status": "approved"},
            "extraction_engine": "forged-engine",
            "confidence_score": 1,
            "error_message": "forged-error",
        }

        for field_name, value in forged_fields.items():
            with self.subTest(field=field_name):
                with self.assertRaises(ValidationError):
                    schemas.DocumentExtractionRequest(
                        **payload,
                        **{field_name: value},
                    )

    async def test_extraction_request_uses_trusted_workflow(self):
        tenant_id = uuid.uuid4()
        document_id = uuid.uuid4()
        actor_user_id = uuid.uuid4()
        expected = object()
        db = object()
        data = schemas.DocumentExtractionRequest(
            tenant_id=tenant_id,
            document_id=document_id,
        )

        with patch(
            "app.routers.run_document_extraction_workflow",
            new_callable=AsyncMock,
            return_value=expected,
        ) as workflow_mock:
            result = await create_document_extraction(
                data=data,
                db=db,
                authorized_tenant_id=tenant_id,
                owner_payload={"sub": str(actor_user_id)},
            )

        self.assertIs(result, expected)
        workflow_mock.assert_awaited_once_with(
            db=db,
            tenant_id=tenant_id,
            document_id=document_id,
            actor_user_id=actor_user_id,
        )

    async def test_extraction_mismatch_stops_before_workflow(self):
        data = SimpleNamespace(
            tenant_id=uuid.uuid4(),
            document_id=uuid.uuid4(),
        )

        with (
            patch(
                "app.routers.run_document_extraction_workflow",
                new_callable=AsyncMock,
            ) as workflow_mock,
            self.assertRaises(HTTPException) as exc,
        ):
            await create_document_extraction(
                data=data,
                db=object(),
                authorized_tenant_id=uuid.uuid4(),
            )

        self.assertEqual(exc.exception.status_code, 403)
        workflow_mock.assert_not_awaited()

    async def test_list_documents_rejects_path_tenant_mismatch_before_query(self):
        requested_tenant_id = uuid.uuid4()
        authorized_tenant_id = uuid.uuid4()

        with (
            patch(
                "app.routers.crud.list_documents",
                new_callable=AsyncMock,
            ) as list_mock,
            self.assertRaises(HTTPException) as exc,
        ):
            await list_documents(
                tenant_id=requested_tenant_id,
                db=object(),
                authorized_tenant_id=authorized_tenant_id,
            )

        self.assertEqual(exc.exception.status_code, 403)
        list_mock.assert_not_awaited()

    async def test_matching_route_tenant_reaches_document_query(self):
        tenant_id = uuid.uuid4()
        expected = [object()]

        with patch(
            "app.routers.crud.list_documents",
            new_callable=AsyncMock,
            return_value=expected,
        ) as list_mock:
            result = await list_documents(
                tenant_id=tenant_id,
                db=object(),
                authorized_tenant_id=tenant_id,
            )

        self.assertIs(result, expected)
        list_mock.assert_awaited_once()


class TenantScopeHelperTests(IsolatedAsyncioTestCase):
    async def test_scope_helper_rejects_mismatch(self):
        with self.assertRaises(HTTPException) as exc:
            enforce_tenant_scope(uuid.uuid4(), uuid.uuid4())

        self.assertEqual(exc.exception.status_code, 403)
