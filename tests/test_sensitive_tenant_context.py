import uuid
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException, Request
from pydantic import ValidationError

from app import routers, schemas


class SensitiveTenantContextTests(IsolatedAsyncioTestCase):
    async def test_sensitive_create_routes_reject_mismatch_before_write(self):
        route_names = (
            "create_review_case",
            "create_audit_log",
            "create_approval",
        )

        for route_name in route_names:
            with self.subTest(route=route_name):
                data = SimpleNamespace(tenant_id=uuid.uuid4())

                route_kwargs = {}
                if route_name == "create_audit_log":
                    route_kwargs["request"] = Request(
                        {"type": "http", "headers": [], "client": None}
                    )

                with (
                    patch.object(
                        routers.crud,
                        route_name,
                        new_callable=AsyncMock,
                    ) as crud_mock,
                    self.assertRaises(HTTPException) as exc,
                ):
                    await getattr(routers, route_name)(
                        data=data,
                        db=object(),
                        authorized_tenant_id=uuid.uuid4(),
                        **route_kwargs,
                    )

                self.assertEqual(exc.exception.status_code, 403)
                crud_mock.assert_not_awaited()

    async def test_sensitive_list_routes_reject_mismatch_before_query(self):
        route_names = ("list_review_cases", "list_approvals")

        for route_name in route_names:
            with self.subTest(route=route_name):
                with (
                    patch.object(
                        routers.crud,
                        route_name,
                        new_callable=AsyncMock,
                    ) as crud_mock,
                    self.assertRaises(HTTPException) as exc,
                ):
                    await getattr(routers, route_name)(
                        tenant_id=uuid.uuid4(),
                        db=object(),
                        authorized_tenant_id=uuid.uuid4(),
                    )

                self.assertEqual(exc.exception.status_code, 403)
                crud_mock.assert_not_awaited()

    def test_approval_decision_contract_rejects_forged_identity(self):
        payload = {
            "tenant_id": uuid.uuid4(),
            "approval_id": uuid.uuid4(),
            "decision": "approved",
        }

        with self.assertRaises(ValidationError):
            schemas.ApprovalDecisionRequest(
                **payload,
                approved_by=uuid.uuid4(),
            )

        with self.assertRaises(ValidationError):
            schemas.ApprovalDecisionRequest(
                **{**payload, "decision": "cancelled"},
            )

    async def test_approval_decision_rejects_mismatch_before_workflow(self):
        data = SimpleNamespace(
            tenant_id=uuid.uuid4(),
            approval_id=uuid.uuid4(),
            decision="approved",
            decision_note=None,
        )

        with (
            patch(
                "app.routers.decide_approval_workflow",
                new_callable=AsyncMock,
            ) as workflow_mock,
            self.assertRaises(HTTPException) as exc,
        ):
            await routers.decide_approval(
                data=data,
                db=object(),
                authorized_tenant_id=uuid.uuid4(),
            )

        self.assertEqual(exc.exception.status_code, 403)
        self.assertEqual(exc.exception.detail, "Tenant access denied")
        workflow_mock.assert_not_awaited()

    def test_creator_identity_fields_are_rejected_at_request_boundary(self):
        with self.assertRaises(ValidationError):
            schemas.DocumentRequest(
                tenant_id=uuid.uuid4(),
                original_filename="forged.pdf",
                storage_key="forged/key",
                uploaded_by=uuid.uuid4(),
            )

        with self.assertRaises(ValidationError):
            schemas.ReviewCaseRequest(
                tenant_id=uuid.uuid4(),
                title="Forged case",
                reason="Identity injection",
                created_by=uuid.uuid4(),
            )

        with self.assertRaises(ValidationError):
            schemas.AuditLogRequest(
                tenant_id=uuid.uuid4(),
                action="forged_action",
                entity_type="forged_entity",
                actor_user_id=uuid.uuid4(),
            )

        with self.assertRaises(ValidationError):
            schemas.ApprovalRequest(
                tenant_id=uuid.uuid4(),
                subject_type="organization",
                subject_id=uuid.uuid4(),
                approval_type="forged_approval",
                requested_by=uuid.uuid4(),
            )

    def test_audit_labels_are_normalized_and_bounded(self):
        tenant_id = uuid.uuid4()
        normalized = schemas.AuditLogRequest(
            tenant_id=tenant_id,
            action="  document_uploaded  ",
            entity_type="  document  ",
        )
        self.assertEqual(normalized.action, "document_uploaded")
        self.assertEqual(normalized.entity_type, "document")

        for field_name in ("action", "entity_type"):
            for invalid_value in ("   ", "x" * 129):
                with self.subTest(field=field_name, value_length=len(invalid_value)):
                    values = {
                        "tenant_id": tenant_id,
                        "action": "valid_action",
                        "entity_type": "valid_entity",
                        field_name: invalid_value,
                    }
                    with self.assertRaises(ValidationError):
                        schemas.AuditLogRequest(**values)

    def test_audit_transport_fields_are_rejected_at_request_boundary(self):
        for field_name in ("request_id", "ip_address", "user_agent"):
            with self.subTest(field=field_name):
                with self.assertRaises(ValidationError):
                    schemas.AuditLogRequest(
                        tenant_id=uuid.uuid4(),
                        action="forged_action",
                        entity_type="forged_entity",
                        **{field_name: "forged"},
                    )

    async def test_creator_identities_use_authenticated_identity(self):
        tenant_id = uuid.uuid4()
        authenticated_user_id = uuid.uuid4()
        cases = (
            (
                "create_document",
                schemas.DocumentRequest(
                    tenant_id=tenant_id,
                    original_filename="verified.pdf",
                    storage_key=f"{tenant_id}/verified.pdf",
                ),
                "uploaded_by",
            ),
            (
                "create_review_case",
                schemas.ReviewCaseRequest(
                    tenant_id=tenant_id,
                    title="Verified case",
                    reason="Manual review",
                ),
                "created_by",
            ),
            (
                "create_audit_log",
                schemas.AuditLogRequest(
                    tenant_id=tenant_id,
                    action="test_action",
                    entity_type="test_entity",
                ),
                "actor_user_id",
            ),
            (
                "create_approval",
                schemas.ApprovalRequest(
                    tenant_id=tenant_id,
                    subject_type="organization",
                    subject_id=uuid.uuid4(),
                    approval_type="test_approval",
                ),
                "requested_by",
            ),
        )

        for route_name, data, identity_field in cases:
            with self.subTest(route=route_name):
                with patch.object(
                    routers.crud,
                    route_name,
                    new_callable=AsyncMock,
                    return_value=object(),
                ) as crud_mock:
                    route_kwargs = {}
                    if route_name == "create_audit_log":
                        route_kwargs["request"] = Request(
                            {
                                "type": "http",
                                "headers": [(b"user-agent", b"hrb-test-agent")],
                                "client": ("198.51.100.25", 4321),
                            }
                        )

                    await getattr(routers, route_name)(
                        data=data,
                        db=object(),
                        authorized_tenant_id=tenant_id,
                        owner_payload={"sub": str(authenticated_user_id)},
                        **route_kwargs,
                    )

                canonical_data = crud_mock.await_args.kwargs["data"]
                self.assertEqual(
                    getattr(canonical_data, identity_field),
                    authenticated_user_id,
                )
                if route_name == "create_audit_log":
                    uuid.UUID(canonical_data.request_id)
                    self.assertEqual(canonical_data.ip_address, "198.51.100.25")
                    self.assertEqual(canonical_data.user_agent, "hrb-test-agent")

    def test_approval_request_fields_are_normalized_and_bounded(self):
        tenant_id = uuid.uuid4()
        normalized = schemas.ApprovalRequest(
            tenant_id=tenant_id,
            subject_type="  Organization  ",
            subject_id=uuid.uuid4(),
            approval_type="  Manual_Review  ",
            reason="valid",
        )
        self.assertEqual(normalized.subject_type, "organization")
        self.assertEqual(normalized.approval_type, "manual_review")

        invalid_codes = (
            ("subject_type", "   "),
            ("subject_type", "x" * 65),
            ("approval_type", "   "),
            ("approval_type", "x" * 129),
        )
        for field_name, invalid_value in invalid_codes:
            with self.subTest(field=field_name, value_length=len(invalid_value)):
                values = {
                    "tenant_id": tenant_id,
                    "subject_type": "organization",
                    "subject_id": uuid.uuid4(),
                    "approval_type": "manual_review",
                    field_name: invalid_value,
                }
                with self.assertRaises(ValidationError):
                    schemas.ApprovalRequest(**values)

        with self.assertRaises(ValidationError):
            schemas.ApprovalRequest(
                tenant_id=tenant_id,
                subject_type="organization",
                subject_id=uuid.uuid4(),
                approval_type="manual_review",
                reason="x" * 2001,
            )

        with self.assertRaises(ValidationError):
            schemas.ApprovalDecisionRequest(
                tenant_id=tenant_id,
                approval_id=uuid.uuid4(),
                decision="approved",
                decision_note="x" * 2001,
            )

    async def test_matching_tenant_reaches_approval_workflow(self):
        tenant_id = uuid.uuid4()
        authenticated_user_id = uuid.uuid4()
        expected = object()
        data = SimpleNamespace(
            tenant_id=tenant_id,
            approval_id=uuid.uuid4(),
            decision="approved",
            decision_note="verified",
        )

        with patch(
            "app.routers.decide_approval_workflow",
            new_callable=AsyncMock,
            return_value=expected,
        ) as workflow_mock:
            result = await routers.decide_approval(
                data=data,
                db=object(),
                authorized_tenant_id=tenant_id,
                owner_payload={"sub": str(authenticated_user_id)},
            )

        self.assertIs(result, expected)
        workflow_mock.assert_awaited_once()
        self.assertEqual(
            workflow_mock.await_args.kwargs["approved_by"],
            authenticated_user_id,
        )
