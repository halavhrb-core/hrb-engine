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


class UserCreationSecurityTests(unittest.IsolatedAsyncioTestCase):
    def test_user_contract_rejects_privileged_and_hash_fields(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.UserCreate(
                tenant_id=uuid4(),
                full_name="Unsafe Owner",
                email="owner@example.test",
                password="a-valid-password",
                password_hash="$2b$12$client.supplied.hash",
                is_owner=True,
                mfa_enabled=True,
            )

    def test_user_contract_rejects_short_passwords(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.UserCreate(
                tenant_id=uuid4(),
                full_name="Short Password",
                email="user@example.test",
                password="short",
            )

    async def test_create_user_hashes_password_and_denies_privilege_by_default(
        self,
    ) -> None:
        request = schemas.UserCreate(
            tenant_id=uuid4(),
            full_name="Tenant User",
            email="user@example.test",
            password="a-valid-password",
        )
        db = AsyncMock()
        db.execute.return_value = ScalarResult(None)

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(return_value=SimpleNamespace(id=request.tenant_id)),
            ) as get_by_id,
            patch.object(
                crud, "get_password_hash", return_value="server-hash"
            ) as hasher,
            patch.object(
                crud,
                "create_record",
                new=AsyncMock(return_value="created"),
            ) as create_record,
        ):
            result = await crud.create_user(db=db, data=request)

        self.assertEqual(result, "created")
        self.assertTrue(get_by_id.await_args.kwargs["for_update"])
        hasher.assert_called_once_with("a-valid-password")
        payload = create_record.await_args.kwargs["data"]
        self.assertEqual(payload["password_hash"], "server-hash")
        self.assertFalse(payload["is_owner"])
        self.assertFalse(payload["mfa_enabled"])
        self.assertNotIn("password", payload)

    async def test_create_user_rejects_existing_tenant_email_before_hashing(
        self,
    ) -> None:
        request = schemas.UserCreate(
            tenant_id=uuid4(),
            full_name="Duplicate Tenant User",
            email=" Existing.User@Example.Test ",
            password="a-valid-password",
        )
        db = AsyncMock()
        db.execute.return_value = ScalarResult(
            SimpleNamespace(id=uuid4(), status="archived")
        )

        with (
            patch.object(
                crud,
                "get_by_id",
                new=AsyncMock(return_value=SimpleNamespace(id=request.tenant_id)),
            ) as get_by_id,
            patch.object(crud, "get_password_hash") as hasher,
            patch.object(crud, "create_record", new=AsyncMock()) as create_record,
        ):
            with self.assertRaises(HTTPException) as raised:
                await crud.create_user(db=db, data=request)

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(request.email, "existing.user@example.test")
        self.assertTrue(get_by_id.await_args.kwargs["for_update"])
        hasher.assert_not_called()
        create_record.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
