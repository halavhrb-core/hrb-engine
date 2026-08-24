import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException

from app import approval_workflow, crud, schemas


class TenantRelationshipIsolationTests(unittest.IsolatedAsyncioTestCase):
    async def test_branch_rejects_organization_from_another_tenant(self):
        db = MagicMock()
        data = schemas.BranchCreate(
            tenant_id=uuid.uuid4(),
            organization_id=uuid.uuid4(),
            name="Cross tenant branch",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_branch(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_user_rejects_branch_outside_selected_organization(self):
        tenant_id = uuid.uuid4()
        organization_id = uuid.uuid4()
        branch_id = uuid.uuid4()
        db = MagicMock()
        duplicate_result = MagicMock()
        duplicate_result.scalar_one_or_none.return_value = None
        db.execute = AsyncMock(return_value=duplicate_result)
        data = schemas.UserCreate(
            tenant_id=tenant_id,
            organization_id=organization_id,
            branch_id=branch_id,
            full_name="Tenant user",
            email="user@example.test",
            password="LongTestPassword123!",
        )

        records = [
            SimpleNamespace(id=tenant_id),
            SimpleNamespace(id=organization_id, tenant_id=tenant_id),
            SimpleNamespace(
                id=branch_id,
                tenant_id=tenant_id,
                organization_id=uuid.uuid4(),
            ),
        ]
        get_by_id = AsyncMock(side_effect=records)
        with patch.object(crud, "get_by_id", new=get_by_id):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_user(db=db, data=data)

        self.assertTrue(get_by_id.await_args_list[0].kwargs["for_update"])
        db.execute.assert_awaited_once()
        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("requested organization", raised.exception.detail)
        db.add.assert_not_called()

    async def test_role_assignment_rejects_cross_tenant_role(self):
        tenant_id = uuid.uuid4()
        user_id = uuid.uuid4()
        role_id = uuid.uuid4()
        db = MagicMock()

        records = [
            SimpleNamespace(id=user_id, tenant_id=tenant_id, status="active"),
            None,
        ]
        with patch.object(crud, "get_by_id", new=AsyncMock(side_effect=records)):
            with self.assertRaises(HTTPException) as raised:
                await crud.assign_role_to_user(
                    db=db,
                    tenant_id=tenant_id,
                    user_id=user_id,
                    role_id=role_id,
                )

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Role does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_document_rejects_uploader_from_another_tenant(self):
        tenant_id = uuid.uuid4()
        db = MagicMock()
        data = schemas.DocumentCreate(
            tenant_id=tenant_id,
            uploaded_by=uuid.uuid4(),
            original_filename="evidence.pdf",
            storage_key="documents/evidence.pdf",
        )

        records = [
            SimpleNamespace(id=tenant_id),
            None,
        ]
        with patch.object(crud, "get_by_id", new=AsyncMock(side_effect=records)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_document(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Uploader does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_document_rejects_branch_outside_selected_organization(self):
        tenant_id = uuid.uuid4()
        organization_id = uuid.uuid4()
        branch_id = uuid.uuid4()
        db = MagicMock()
        data = schemas.DocumentCreate(
            tenant_id=tenant_id,
            organization_id=organization_id,
            branch_id=branch_id,
            original_filename="evidence.pdf",
            storage_key="documents/evidence.pdf",
        )

        records = [
            SimpleNamespace(id=tenant_id),
            SimpleNamespace(id=organization_id, tenant_id=tenant_id),
            SimpleNamespace(
                id=branch_id,
                tenant_id=tenant_id,
                organization_id=uuid.uuid4(),
            ),
        ]
        with patch.object(crud, "get_by_id", new=AsyncMock(side_effect=records)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_document(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("requested organization", raised.exception.detail)
        db.add.assert_not_called()

    async def test_extraction_rejects_document_from_another_tenant(self):
        db = MagicMock()
        data = schemas.DocumentExtractionCreate(
            tenant_id=uuid.uuid4(),
            document_id=uuid.uuid4(),
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_document_extraction(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Document does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_review_case_rejects_assignee_from_another_tenant(self):
        tenant_id = uuid.uuid4()
        db = MagicMock()
        data = schemas.ReviewCaseCreate(
            tenant_id=tenant_id,
            assigned_to=uuid.uuid4(),
            title="Review evidence",
            reason="Manual verification required",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_review_case(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Assigned user does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_audit_log_rejects_actor_from_another_tenant(self):
        db = MagicMock()
        data = schemas.AuditLogCreate(
            tenant_id=uuid.uuid4(),
            actor_user_id=uuid.uuid4(),
            action="document_viewed",
            entity_type="document",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_audit_log(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Audit actor does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_approval_rejects_requester_from_another_tenant(self):
        db = MagicMock()
        data = schemas.ApprovalCreate(
            tenant_id=uuid.uuid4(),
            requested_by=uuid.uuid4(),
            subject_type="document",
            subject_id=uuid.uuid4(),
            approval_type="document_review",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_approval(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Approval requester does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_approval_rejects_subject_from_another_tenant(self):
        db = MagicMock()
        data = schemas.ApprovalCreate(
            tenant_id=uuid.uuid4(),
            subject_type="document",
            subject_id=uuid.uuid4(),
            approval_type="document_review",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_approval(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Approval subject does not belong", raised.exception.detail)
        db.add.assert_not_called()

    async def test_approval_rejects_unknown_subject_type(self):
        db = MagicMock()
        data = schemas.ApprovalCreate(
            tenant_id=uuid.uuid4(),
            subject_type="external_runtime",
            subject_id=uuid.uuid4(),
            approval_type="runtime_change",
        )

        with self.assertRaises(HTTPException) as raised:
            await crud.create_approval(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("Unsupported approval subject type", raised.exception.detail)
        db.add.assert_not_called()

    async def test_approval_decision_cannot_overwrite_final_decision(self):
        tenant_id = uuid.uuid4()
        original_approver = uuid.uuid4()
        approval = SimpleNamespace(
            id=uuid.uuid4(),
            approved_by=original_approver,
            status="approved",
            approval_status="approved",
            decision_note="Original decision",
        )
        db = MagicMock()
        get_by_id = AsyncMock(return_value=approval)

        with patch.object(crud, "get_by_id", new=get_by_id):
            with self.assertRaises(HTTPException) as raised:
                await approval_workflow.decide_approval_workflow(
                    db=db,
                    tenant_id=tenant_id,
                    approval_id=approval.id,
                    approved_by=uuid.uuid4(),
                    decision="rejected",
                    decision_note="Overwrite attempt",
                )

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(approval.approved_by, original_approver)
        self.assertEqual(approval.status, "approved")
        self.assertEqual(approval.decision_note, "Original decision")
        self.assertEqual(get_by_id.await_count, 1)
        db.commit.assert_not_called()

    async def test_approval_decision_rejects_cross_tenant_approver(self):
        tenant_id = uuid.uuid4()
        approval = SimpleNamespace(
            id=uuid.uuid4(),
            approved_by=None,
            status="pending",
            approval_status="pending",
        )
        db = MagicMock()

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(side_effect=[approval, None]),
            ),
            self.assertRaises(HTTPException) as raised,
        ):
            await approval_workflow.decide_approval_workflow(
                db=db,
                tenant_id=tenant_id,
                approval_id=approval.id,
                approved_by=uuid.uuid4(),
                decision="approved",
            )

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIsNone(approval.approved_by)
        self.assertEqual(approval.status, "pending")

    async def test_approval_decision_and_audit_share_one_commit(self):
        tenant_id = uuid.uuid4()
        approver_id = uuid.uuid4()
        approval = SimpleNamespace(
            id=uuid.uuid4(),
            approved_by=None,
            status="pending",
            approval_status="pending",
            decision_note=None,
            decided_at=None,
            updated_at=None,
            subject_type="document",
            subject_id=uuid.uuid4(),
        )
        approver = SimpleNamespace(
            id=approver_id,
            tenant_id=tenant_id,
            status="active",
        )
        db = MagicMock()
        db.commit = AsyncMock()
        db.refresh = AsyncMock()

        with patch.object(
            crud,
            "get_by_id",
            new=AsyncMock(side_effect=[approval, approver]),
        ):
            result = await approval_workflow.decide_approval_workflow(
                db=db,
                tenant_id=tenant_id,
                approval_id=approval.id,
                approved_by=approver_id,
                decision="approved",
                decision_note="Verified",
            )

        self.assertIs(result, approval)
        self.assertEqual(approval.status, "approved")
        self.assertEqual(approval.approval_status, "approved")
        self.assertEqual(approval.decided_at, approval.updated_at)
        self.assertIsNotNone(approval.decided_at.tzinfo)
        self.assertIsNotNone(approval.decided_at.utcoffset())
        db.commit.assert_awaited_once()
        db.refresh.assert_awaited_once_with(approval)
        db.add.assert_called_once()
        audit_log = db.add.call_args.args[0]
        self.assertEqual(audit_log.tenant_id, tenant_id)
        self.assertEqual(audit_log.actor_user_id, approver_id)
        self.assertEqual(audit_log.action, "approval_approved")
        self.assertEqual(audit_log.entity_id, approval.id)

    async def test_organization_rejects_unknown_tenant(self):
        db = MagicMock()
        data = schemas.OrganizationCreate(
            tenant_id=uuid.uuid4(),
            name="Unknown tenant organization",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_organization(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertEqual(raised.exception.detail, "Tenant does not exist")
        db.add.assert_not_called()

    async def test_role_rejects_unknown_tenant(self):
        db = MagicMock()
        data = schemas.RoleCreate(
            tenant_id=uuid.uuid4(),
            name="Operations manager",
            code="operations_manager",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_role(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertEqual(raised.exception.detail, "Tenant does not exist")
        db.add.assert_not_called()

    async def test_permission_rejects_unknown_tenant(self):
        db = MagicMock()
        data = schemas.PermissionCreate(
            tenant_id=uuid.uuid4(),
            name="Approve purchase",
            code="purchases.approve",
            scope="purchases",
        )

        with patch.object(crud, "get_by_id", new=AsyncMock(return_value=None)):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_permission(db=db, data=data)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertEqual(raised.exception.detail, "Tenant does not exist")
        db.add.assert_not_called()

    async def test_role_assignment_rejects_inactive_user(self):
        tenant_id = uuid.uuid4()
        user_id = uuid.uuid4()
        role_id = uuid.uuid4()
        db = MagicMock()

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(
                    return_value=SimpleNamespace(
                        id=user_id,
                        tenant_id=tenant_id,
                        status="disabled",
                    ),
                ),
            ),
            self.assertRaises(HTTPException) as raised,
        ):
            await crud.assign_role_to_user(
                db=db,
                tenant_id=tenant_id,
                user_id=user_id,
                role_id=role_id,
            )

        self.assertEqual(raised.exception.status_code, 422)
        self.assertEqual(raised.exception.detail, "User is not active")
        db.add.assert_not_called()

    async def test_role_assignment_rejects_inactive_role(self):
        tenant_id = uuid.uuid4()
        user_id = uuid.uuid4()
        role_id = uuid.uuid4()
        db = MagicMock()
        records = [
            SimpleNamespace(
                id=user_id,
                tenant_id=tenant_id,
                status="active",
            ),
            SimpleNamespace(
                id=role_id,
                tenant_id=tenant_id,
                status="archived",
            ),
        ]

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(side_effect=records),
            ),
            self.assertRaises(HTTPException) as raised,
        ):
            await crud.assign_role_to_user(
                db=db,
                tenant_id=tenant_id,
                user_id=user_id,
                role_id=role_id,
            )

        self.assertEqual(raised.exception.status_code, 422)
        self.assertEqual(raised.exception.detail, "Role is not active")
        db.add.assert_not_called()

    async def test_duplicate_active_role_assignment_is_rejected(self):
        tenant_id = uuid.uuid4()
        user_id = uuid.uuid4()
        role_id = uuid.uuid4()
        db = MagicMock()
        duplicate_result = MagicMock()
        duplicate_result.scalar_one_or_none.return_value = SimpleNamespace(
            id=uuid.uuid4(),
            status="active",
        )
        db.execute = AsyncMock(return_value=duplicate_result)
        get_by_id = AsyncMock(
            side_effect=[
                SimpleNamespace(
                    id=user_id,
                    tenant_id=tenant_id,
                    status="active",
                ),
                SimpleNamespace(
                    id=role_id,
                    tenant_id=tenant_id,
                    status="active",
                ),
            ],
        )

        with patch.object(crud, "get_by_id", new=get_by_id):
            with self.assertRaises(HTTPException) as raised:
                await crud.assign_role_to_user(
                    db=db,
                    tenant_id=tenant_id,
                    user_id=user_id,
                    role_id=role_id,
                )

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(
            raised.exception.detail,
            "Active role assignment already exists",
        )
        self.assertTrue(
            all(call.kwargs["for_update"] for call in get_by_id.await_args_list),
        )
        db.add.assert_not_called()


if __name__ == "__main__":
    unittest.main()
