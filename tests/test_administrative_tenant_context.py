import uuid
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from app import routers


class AdministrativeTenantContextTests(IsolatedAsyncioTestCase):
    async def test_create_routes_reject_body_tenant_mismatch_before_write(self):
        route_names = (
            "create_organization",
            "create_branch",
            "create_user",
            "create_role",
            "create_permission",
        )

        for route_name in route_names:
            with self.subTest(route=route_name):
                requested_tenant_id = uuid.uuid4()
                authorized_tenant_id = uuid.uuid4()
                data = SimpleNamespace(tenant_id=requested_tenant_id)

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
                        authorized_tenant_id=authorized_tenant_id,
                    )

                self.assertEqual(exc.exception.status_code, 403)
                self.assertEqual(exc.exception.detail, "Tenant access denied")
                crud_mock.assert_not_awaited()

    async def test_list_routes_reject_path_tenant_mismatch_before_query(self):
        route_names = (
            "list_organizations",
            "list_branches",
            "list_users",
            "list_roles",
            "list_permissions",
        )

        for route_name in route_names:
            with self.subTest(route=route_name):
                requested_tenant_id = uuid.uuid4()
                authorized_tenant_id = uuid.uuid4()

                with (
                    patch.object(
                        routers.crud,
                        route_name,
                        new_callable=AsyncMock,
                    ) as crud_mock,
                    self.assertRaises(HTTPException) as exc,
                ):
                    await getattr(routers, route_name)(
                        tenant_id=requested_tenant_id,
                        db=object(),
                        authorized_tenant_id=authorized_tenant_id,
                    )

                self.assertEqual(exc.exception.status_code, 403)
                self.assertEqual(exc.exception.detail, "Tenant access denied")
                crud_mock.assert_not_awaited()

    async def test_matching_tenant_reaches_administrative_query(self):
        tenant_id = uuid.uuid4()
        expected = [object()]

        with patch.object(
            routers.crud,
            "list_roles",
            new_callable=AsyncMock,
            return_value=expected,
        ) as crud_mock:
            result = await routers.list_roles(
                tenant_id=tenant_id,
                db=object(),
                authorized_tenant_id=tenant_id,
            )

        self.assertIs(result, expected)
        crud_mock.assert_awaited_once()
