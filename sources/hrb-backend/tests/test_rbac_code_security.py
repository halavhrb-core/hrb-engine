from __future__ import annotations

import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError

from app import crud, schemas


class ScalarResult:
    def __init__(self, value):
        self.value = value

    def scalar_one_or_none(self):
        return self.value


class RbacCodeSecurityTests(unittest.IsolatedAsyncioTestCase):
    def test_role_and_permission_codes_are_normalized(self) -> None:
        tenant_id = uuid4()
        role = schemas.RoleCreate(
            tenant_id=tenant_id,
            name="Operations Manager",
            code=" Operations_Manager ",
        )
        permission = schemas.PermissionCreate(
            tenant_id=tenant_id,
            name="Approve Purchases",
            code=" Purchases.Approve ",
            scope=" Purchases ",
        )

        self.assertEqual(role.code, "operations_manager")
        self.assertEqual(permission.code, "purchases.approve")
        self.assertEqual(permission.scope, "purchases")

    def test_blank_rbac_codes_are_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.RoleCreate(
                tenant_id=uuid4(),
                name="Invalid Role",
                code="   ",
            )

        with self.assertRaises(ValidationError):
            schemas.PermissionCreate(
                tenant_id=uuid4(),
                name="Invalid Permission",
                code="   ",
                scope="invalid",
            )

        with self.assertRaises(ValidationError):
            schemas.PermissionCreate(
                tenant_id=uuid4(),
                name="Invalid Permission Scope",
                code="valid.code",
                scope="   ",
            )

    def test_rbac_codes_and_scopes_are_bounded(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.RoleCreate(
                tenant_id=uuid4(),
                name="Oversized Role Code",
                code="r" * 129,
            )

        with self.assertRaises(ValidationError):
            schemas.PermissionCreate(
                tenant_id=uuid4(),
                name="Oversized Permission Scope",
                code="valid.code",
                scope="s" * 129,
            )

    def test_system_flags_cannot_be_set_by_creation_requests(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.RoleCreate(
                tenant_id=uuid4(),
                name="Forged System Role",
                code="forged_system_role",
                is_system_role=True,
            )

        with self.assertRaises(ValidationError):
            schemas.PermissionCreate(
                tenant_id=uuid4(),
                name="Forged Sensitive Permission",
                code="forged.sensitive",
                scope="system",
                is_sensitive=True,
            )

        self.assertIn("is_system_role", schemas.RoleRead.model_fields)
        self.assertIn("is_sensitive", schemas.PermissionRead.model_fields)

    async def test_duplicate_role_code_is_rejected_before_write(self) -> None:
        request = schemas.RoleCreate(
            tenant_id=uuid4(),
            name="Duplicate Role",
            code=" Operations_Manager ",
        )
        db = AsyncMock()
        db.execute.return_value = ScalarResult(SimpleNamespace(id=uuid4()))

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(return_value=SimpleNamespace(id=request.tenant_id)),
            ) as get_by_id,
            patch.object(crud, "create_record", new=AsyncMock()) as create_record,
        ):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_role(db=db, data=request)

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(request.code, "operations_manager")
        self.assertTrue(get_by_id.await_args.kwargs["for_update"])
        create_record.assert_not_awaited()

    async def test_duplicate_permission_code_is_rejected_before_write(self) -> None:
        request = schemas.PermissionCreate(
            tenant_id=uuid4(),
            name="Duplicate Permission",
            code=" Purchases.Approve ",
            scope="purchases",
        )
        db = AsyncMock()
        db.execute.return_value = ScalarResult(SimpleNamespace(id=uuid4()))

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(return_value=SimpleNamespace(id=request.tenant_id)),
            ) as get_by_id,
            patch.object(crud, "create_record", new=AsyncMock()) as create_record,
        ):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_permission(db=db, data=request)

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(request.code, "purchases.approve")
        self.assertTrue(get_by_id.await_args.kwargs["for_update"])
        create_record.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
