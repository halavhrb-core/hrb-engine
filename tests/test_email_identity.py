from __future__ import annotations

import unittest
from unittest.mock import AsyncMock
from uuid import uuid4

from pydantic import ValidationError

from app import auth, schemas


class DatabaseResult:
    def scalar_one_or_none(self):
        return None


class EmailIdentityTests(unittest.IsolatedAsyncioTestCase):
    def test_user_and_login_contracts_normalize_email(self) -> None:
        user = schemas.UserCreate(
            tenant_id=uuid4(),
            full_name="Tenant User",
            email="  User@Example.TEST  ",
            password="a-valid-password",
        )
        login = schemas.LoginRequest(
            tenant_id=user.tenant_id,
            email="  User@Example.TEST  ",
            password="a-valid-password",
        )

        self.assertEqual(user.email, "user@example.test")
        self.assertEqual(login.email, "user@example.test")

    def test_blank_email_is_rejected_by_user_and_login_contracts(self) -> None:
        with self.assertRaises(ValidationError):
            schemas.UserCreate(
                tenant_id=uuid4(),
                full_name="Tenant User",
                email="   ",
                password="a-valid-password",
            )

        with self.assertRaises(ValidationError):
            schemas.LoginRequest(
                tenant_id=uuid4(),
                email="   ",
                password="a-valid-password",
            )

    async def test_authentication_normalizes_email_before_query(self) -> None:
        db = AsyncMock()
        db.execute.return_value = DatabaseResult()

        result = await auth.authenticate_user(
            db=db,
            tenant_id=uuid4(),
            email="  User@Example.TEST  ",
            password="a-valid-password",
        )

        self.assertIsNone(result)
        query = db.execute.await_args.args[0]
        self.assertIn("user@example.test", query.compile().params.values())

    async def test_invalid_email_fails_before_database_access(self) -> None:
        db = AsyncMock()

        result = await auth.authenticate_user(
            db=db,
            tenant_id=uuid4(),
            email="   ",
            password="a-valid-password",
        )

        self.assertIsNone(result)
        db.execute.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
