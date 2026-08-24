import uuid
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, MagicMock, patch

from pydantic import ValidationError

from app import schemas
from app.auth import authenticate_user


class AuthenticationStatusTests(IsolatedAsyncioTestCase):
    def test_login_contract_rejects_unbounded_or_extra_inputs(self):
        tenant_id = uuid.uuid4()

        with self.assertRaises(ValidationError):
            schemas.LoginRequest(
                tenant_id=tenant_id,
                email="user@example.invalid",
                password="",
            )

        with self.assertRaises(ValidationError):
            schemas.LoginRequest(
                tenant_id=tenant_id,
                email="user@example.invalid",
                password="x" * 129,
            )

        with self.assertRaises(ValidationError):
            schemas.LoginRequest(
                tenant_id=tenant_id,
                email="user@example.invalid",
                password="valid-password",
                is_owner=True,
            )

    async def test_successful_legacy_login_rehashes_before_token_issue(self):
        user = SimpleNamespace(
            id=uuid.uuid4(),
            tenant_id=uuid.uuid4(),
            email="legacy@example.invalid",
            password_hash="legacy-hash",
            is_owner=False,
            status="active",
        )
        query_result = MagicMock()
        query_result.scalar_one_or_none.return_value = user
        db = MagicMock()
        db.execute = AsyncMock(return_value=query_result)
        db.commit = AsyncMock()

        with (
            patch("app.auth.verify_password", return_value=True),
            patch(
                "app.auth.get_updated_password_hash",
                return_value="modern-hash",
            ) as update_hash,
            patch(
                "app.auth.create_access_token",
                return_value="access-token",
            ) as create_access_token,
        ):
            token = await authenticate_user(
                db=db,
                tenant_id=user.tenant_id,
                email=user.email,
                password="legacy-valid-password",
            )

        self.assertEqual(token, "access-token")
        self.assertEqual(user.password_hash, "modern-hash")
        update_hash.assert_called_once_with(
            "legacy-valid-password",
            "legacy-hash",
        )
        db.commit.assert_awaited_once()
        create_access_token.assert_called_once()

    async def test_inactive_user_does_not_receive_access_token(self):
        inactive_user = SimpleNamespace(
            id=uuid.uuid4(),
            tenant_id=uuid.uuid4(),
            email="inactive@example.invalid",
            password_hash="unused",
            is_owner=False,
            status="suspended",
        )
        query_result = MagicMock()
        query_result.scalar_one_or_none.return_value = inactive_user
        db = MagicMock()
        db.execute = AsyncMock(return_value=query_result)

        with (
            patch("app.auth.verify_password") as verify_password,
            patch("app.auth.create_access_token") as create_access_token,
        ):
            token = await authenticate_user(
                db=db,
                tenant_id=inactive_user.tenant_id,
                email=inactive_user.email,
                password="not-evaluated",
            )

        self.assertIsNone(token)
        verify_password.assert_not_called()
        create_access_token.assert_not_called()

    async def test_inactive_tenant_does_not_receive_access_token(self):
        tenant_id = uuid.uuid4()
        query_result = MagicMock()
        query_result.scalar_one_or_none.return_value = None
        db = MagicMock()
        db.execute = AsyncMock(return_value=query_result)

        with (
            patch("app.auth.verify_password") as verify_password,
            patch("app.auth.create_access_token") as create_access_token,
        ):
            token = await authenticate_user(
                db=db,
                tenant_id=tenant_id,
                email="active.user@example.invalid",
                password="not-evaluated",
            )

        self.assertIsNone(token)
        statement = str(db.execute.await_args.args[0])
        self.assertIn("JOIN tenants", statement)
        self.assertIn("tenants.status", statement)
        verify_password.assert_not_called()
        create_access_token.assert_not_called()
