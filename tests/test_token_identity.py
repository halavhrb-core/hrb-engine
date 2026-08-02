from __future__ import annotations

import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.dependencies import get_current_token_payload
from app.security import create_access_token


class DatabaseResult:
    def __init__(self, row):
        self.row = row

    def first(self):
        return self.row


class TokenIdentityTests(unittest.IsolatedAsyncioTestCase):
    @staticmethod
    def credentials(token: str) -> HTTPAuthorizationCredentials:
        return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    async def test_database_overrides_stale_owner_and_email_claims(self) -> None:
        user_id = uuid4()
        tenant_id = uuid4()
        token = create_access_token(
            subject=str(user_id),
            extra_claims={
                "tenant_id": str(tenant_id),
                "email": "stale@example.test",
                "is_owner": True,
            },
        )
        user = SimpleNamespace(
            id=user_id,
            tenant_id=tenant_id,
            email="current@example.test",
            is_owner=False,
        )
        tenant = SimpleNamespace(id=tenant_id)
        db = AsyncMock()
        db.execute.return_value = DatabaseResult((user, tenant))

        payload = await get_current_token_payload(
            credentials=self.credentials(token),
            db=db,
        )

        self.assertFalse(payload["is_owner"])
        self.assertEqual(payload["email"], "current@example.test")
        self.assertEqual(payload["tenant_id"], str(tenant_id))

    async def test_inactive_or_missing_identity_is_rejected(self) -> None:
        token = create_access_token(
            subject=str(uuid4()),
            extra_claims={"tenant_id": str(uuid4())},
        )
        db = AsyncMock()
        db.execute.return_value = DatabaseResult(None)

        with self.assertRaises(HTTPException) as caught:
            await get_current_token_payload(
                credentials=self.credentials(token),
                db=db,
            )

        self.assertEqual(caught.exception.status_code, 401)

    async def test_non_uuid_identity_is_rejected_before_database_access(self) -> None:
        token = create_access_token(
            subject="not-a-uuid",
            extra_claims={"tenant_id": str(uuid4())},
        )
        db = AsyncMock()

        with self.assertRaises(HTTPException) as caught:
            await get_current_token_payload(
                credentials=self.credentials(token),
                db=db,
            )

        self.assertEqual(caught.exception.status_code, 401)
        db.execute.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
