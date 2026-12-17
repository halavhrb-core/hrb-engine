import os
import unittest
from datetime import datetime, timezone
from uuid import uuid4

from sensor_events import SensorEventError
from sensor_inbox import SensorEventInbox


RUN_POSTGRES = os.environ.get("HRB_SENSOR_INBOX_POSTGRES_TEST") == "1"


@unittest.skipUnless(RUN_POSTGRES, "set HRB_SENSOR_INBOX_POSTGRES_TEST=1 in disposable CI")
class SensorInboxPostgresTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import asyncpg

        self.database_url = os.environ["DATABASE_URL"]
        if self.database_url.rsplit("/", 1)[-1].split("?", 1)[0] != "hrb_test":
            self.fail("The exact disposable hrb_test database is required")
        self.pool = await asyncpg.create_pool(self.database_url, min_size=1, max_size=2)
        self.inbox = SensorEventInbox(self.pool)
        self.tenant_a = f"sensor-inbox-a-{uuid4()}"
        self.tenant_b = f"sensor-inbox-b-{uuid4()}"
        self.device_a = str(uuid4())
        self.device_b = str(uuid4())
        async with self.pool.acquire() as connection:
            for tenant in (self.tenant_a, self.tenant_b):
                await connection.execute(
                    "INSERT INTO tenants(id,name,plan,is_active,settings) VALUES($1,$1,'full_platform',true,'{}'::jsonb)",
                    tenant,
                )
                user_id = await connection.fetchval(
                    "INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES($1,'Sensor Inbox Test','test','admin',$2,'active') RETURNING id",
                    f"sensor-inbox-{tenant}", tenant,
                )
                site_id = await connection.fetchval(
                    "INSERT INTO branches(tenant_id,code,name,operating_profile) VALUES($1,$2,$2,'{}'::jsonb) RETURNING id",
                    tenant, f"SENSOR-{str(uuid4())[:8]}",
                )
                device_id = self.device_a if tenant == self.tenant_a else self.device_b
                await connection.execute(
                    "INSERT INTO tenant_devices(id,tenant_id,branch_id,name,device_type,created_by) VALUES($1::uuid,$2,$3,'Synthetic sensor','SENSOR',$4)",
                    device_id, tenant, site_id, user_id,
                )
                if tenant == self.tenant_a:
                    self.site_a = site_id
                else:
                    self.site_b = site_id

    async def asyncTearDown(self):
        async with self.pool.acquire() as connection:
            for tenant in (self.tenant_a, self.tenant_b):
                await connection.execute("DELETE FROM sensor_event_inbox WHERE tenant_id=$1", tenant)
                await connection.execute("DELETE FROM tenant_devices WHERE tenant_id=$1", tenant)
                await connection.execute("DELETE FROM branches WHERE tenant_id=$1", tenant)
                await connection.execute("DELETE FROM users WHERE tenant_id=$1", tenant)
                await connection.execute("DELETE FROM tenants WHERE id=$1", tenant)
        await self.pool.close()

    def event(self, **overrides):
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        value = {
            "event_id": str(uuid4()), "tenant_id": self.tenant_a,
            "device_id": self.device_a, "site_id": self.site_a, "zone_id": None,
            "event_type": "TEMPERATURE", "occurred_at": now, "received_at": now,
            "protocol": "MQTT", "quality": "GOOD", "value": 24.5,
            "unit": "CELSIUS", "delayed": False, "payload_sha256": "a" * 64,
        }
        value.update(overrides)
        return value

    async def test_admits_active_device_and_suppresses_published_duplicate_after_restart(self):
        event = self.event()
        self.assertEqual((await self.inbox.admit(event)).state, "INSERTED")
        await self.inbox.mark_publish_attempt(event)
        await self.inbox.mark_published(event)
        restarted = SensorEventInbox(self.pool)
        self.assertEqual((await restarted.admit(event)).state, "PUBLISHED")
        count = await self.pool.fetchval(
            "SELECT count(*) FROM sensor_event_inbox WHERE tenant_id=$1 AND event_id=$2::uuid",
            self.tenant_a, event["event_id"],
        )
        self.assertEqual(count, 1)

    async def test_bind_aware_timestamps_without_changing_wire_data(self):
        event = self.event(
            occurred_at="2026-12-17T03:11:00.125+03:00",
            received_at="2026-12-17T00:11:01.456Z",
        )
        original = event.copy()
        await self.inbox.admit(event)
        row = await self.pool.fetchrow(
            "SELECT occurred_at, received_at FROM sensor_event_inbox "
            "WHERE tenant_id=$1 AND event_id=$2::uuid",
            event["tenant_id"], event["event_id"],
        )
        self.assertEqual(row["occurred_at"], datetime(2026, 12, 17, 0, 11, 0, 125000, tzinfo=timezone.utc))
        self.assertEqual(row["received_at"], datetime(2026, 12, 17, 0, 11, 1, 456000, tzinfo=timezone.utc))
        self.assertEqual(event, original)

    async def test_invalid_or_naive_timestamps_do_not_persist(self):
        for key in ("occurred_at", "received_at"):
            for invalid in ("2026-12-17T03:11:00", "not a timestamp", None):
                with self.assertRaisesRegex(SensorEventError, key.upper()):
                    await self.inbox.admit(self.event(**{key: invalid}))
        count = await self.pool.fetchval(
            "SELECT count(*) FROM sensor_event_inbox WHERE tenant_id=$1", self.tenant_a
        )
        self.assertEqual(count, 0)

    async def test_pending_redelivery_retries_but_conflicting_payload_fails(self):
        event = self.event()
        self.assertEqual((await self.inbox.admit(event)).state, "INSERTED")
        self.assertEqual((await self.inbox.admit(event)).state, "PENDING")
        with self.assertRaisesRegex(SensorEventError, "EVENT_ID_PAYLOAD_CONFLICT"):
            await self.inbox.admit({**event, "payload_sha256": "b" * 64})

    async def test_rejects_inactive_site_and_tenant(self):
        async with self.pool.acquire() as connection:
            await connection.execute(
                "UPDATE branches SET is_active=false WHERE tenant_id=$1 AND id=$2",
                self.tenant_a, self.site_a,
            )
        try:
            with self.assertRaisesRegex(SensorEventError, "REGISTERED_DEVICE_NOT_FOUND"):
                await self.inbox.admit(self.event())
        finally:
            async with self.pool.acquire() as connection:
                await connection.execute(
                    "UPDATE branches SET is_active=true WHERE tenant_id=$1 AND id=$2",
                    self.tenant_a, self.site_a,
                )

        async with self.pool.acquire() as connection:
            await connection.execute(
                "UPDATE tenants SET is_active=false WHERE id=$1",
                self.tenant_a,
            )
        try:
            with self.assertRaisesRegex(SensorEventError, "REGISTERED_DEVICE_NOT_FOUND"):
                await self.inbox.admit(self.event())
        finally:
            async with self.pool.acquire() as connection:
                await connection.execute(
                    "UPDATE tenants SET is_active=true WHERE id=$1",
                    self.tenant_a,
                )

    async def test_rejects_cross_tenant_device_and_wrong_site(self):
        with self.assertRaisesRegex(SensorEventError, "REGISTERED_DEVICE_NOT_FOUND"):
            await self.inbox.admit(self.event(device_id=self.device_b))
        with self.assertRaisesRegex(SensorEventError, "REGISTERED_DEVICE_NOT_FOUND"):
            await self.inbox.admit(self.event(site_id=self.site_b))


if __name__ == "__main__":
    unittest.main()
