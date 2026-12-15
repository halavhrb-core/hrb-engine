import asyncio
import hashlib
import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from offline_spool import OfflineEventSpool, replay_once, validate_disposable_nats_url
from sensor_events import OUTPUT_SUBJECT, normalize_sensor_event, sensor_subject_scope
from sensor_inbox import SensorEventInbox, publish_admitted_event


RUN_INTEGRATION = os.environ.get("HRB_OFFLINE_REPLAY_INTEGRATION_TEST") == "1"
RECEIPT_FILES = [
    "hrb/bridges/nats/offline_spool.py",
    "hrb/bridges/nats/sensor_events.py",
    "hrb/bridges/nats/sensor_inbox.py",
    "hrb/bridges/nats/coordinator.py",
    "hrb/bridges/nats/test_offline_replay_postgres_nats.py",
]
RECEIPT_GATES = [
    "offlineRetryRecorded", "sqliteRestartRecovered", "jetStreamIngressAccepted",
    "registeredDeviceAdmitted", "normalizedOutputPublished", "outputMessageIdNamespaced",
    "edgePostIngressPublishCrashRecovered", "postgresqlDuplicateSuppressed",
    "secondNormalizedOutputSuppressed", "localSpoolDelivered",
    "disposableBrokerEndpointValidated",
]


def write_pass_receipt(path: str) -> None:
    """Called only after the integration assertions complete successfully."""
    candidate_sha = os.environ.get("GITHUB_SHA", "")
    if len(candidate_sha) != 40 or any(ch not in "0123456789abcdef" for ch in candidate_sha):
        raise RuntimeError("GITHUB_SHA must be an exact lowercase SHA")
    repository_root = Path(__file__).resolve().parents[3]
    digest = hashlib.sha256()
    for relative in RECEIPT_FILES:
        digest.update(relative.encode())
        digest.update(b"\0")
        digest.update((repository_root / relative).read_bytes())
        digest.update(b"\0")
    receipt = {
        "schemaVersion": 1,
        "receiptType": "CI_POSTGRESQL_NATS_OFFLINE_REPLAY",
        "candidateSha": candidate_sha,
        "database": "hrb_test",
        "broker": "DISPOSABLE_NATS_JETSTREAM",
        "brokerEndpointScope": "NUMERIC_LOOPBACK_ONLY",
        "manifestFiles": RECEIPT_FILES,
        "manifestSha256": digest.hexdigest(),
        "testCommand": "HRB_OFFLINE_REPLAY_INTEGRATION_TEST=1 python3 -m unittest -v test_offline_replay_postgres_nats.py",
        "syntheticOnly": True,
        "productionDataTouched": False,
        "physicalDeviceContacted": False,
        "gates": {gate: "PASS" for gate in RECEIPT_GATES},
        "observedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    }
    receipt_path = Path(path)
    receipt_path.parent.mkdir(parents=True, exist_ok=True)
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")


@unittest.skipUnless(RUN_INTEGRATION, "set HRB_OFFLINE_REPLAY_INTEGRATION_TEST=1 in disposable CI")
class OfflineReplayPostgresNatsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.nats_url = validate_disposable_nats_url(
            os.environ.get("NATS_TEST_URL", "nats://127.0.0.1:4222")
        )
        import asyncpg
        import nats
        from nats.js.api import StreamConfig

        self.database_url = os.environ["DATABASE_URL"]
        if self.database_url.rsplit("/", 1)[-1].split("?", 1)[0] != "hrb_test":
            self.fail("The exact disposable hrb_test database is required")
        self.pool = await asyncpg.create_pool(self.database_url, min_size=1, max_size=3)
        self.inbox = SensorEventInbox(self.pool)
        self.tenant = str(uuid4())
        self.device = str(uuid4())
        self.event_id = str(uuid4())
        self.subject = f"hrb_ingress.sensor.v1.{self.tenant}.{self.device}"
        async with self.pool.acquire() as connection:
            await connection.execute(
                "INSERT INTO tenants(id,name,plan,is_active,settings) VALUES($1,$1,'full_platform',true,'{}'::jsonb)",
                self.tenant,
            )
            self.user_id = await connection.fetchval(
                "INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES($1,'Offline Replay Test','test','admin',$2,'active') RETURNING id",
                f"offline-replay-{self.tenant}", self.tenant,
            )
            self.site_id = await connection.fetchval(
                "INSERT INTO branches(tenant_id,code,name,operating_profile) VALUES($1,$2,$2,'{}'::jsonb) RETURNING id",
                self.tenant, f"REPLAY-{str(uuid4())[:8]}",
            )
            await connection.execute(
                "INSERT INTO tenant_devices(id,tenant_id,branch_id,name,device_type,created_by) VALUES($1::uuid,$2,$3,'Synthetic replay sensor','SENSOR',$4)",
                self.device, self.tenant, self.site_id, self.user_id,
            )

        self.nc = None
        last_error = None
        for _ in range(30):
            try:
                self.nc = await nats.connect(
                    self.nats_url,
                    user=os.environ.get("NATS_TEST_USER", "hrb"),
                    password=os.environ.get("NATS_TEST_PASSWORD", "hrb_ci"),
                    connect_timeout=1,
                )
                break
            except Exception as error:
                last_error = error
                await asyncio.sleep(0.25)
        if self.nc is None:
            raise RuntimeError("NATS_TEST_SERVER_UNAVAILABLE") from last_error

        self.js = self.nc.jetstream()
        self.stream = f"HRB_REPLAY_{uuid4().hex[:12].upper()}"
        await self.js.add_stream(StreamConfig(
            name=self.stream,
            subjects=[self.subject, OUTPUT_SUBJECT],
            duplicate_window=1.0,
        ))
        self.outputs = asyncio.Queue()
        async def output_handler(msg):
            await self.outputs.put(msg)

        self.output_sub = await self.nc.subscribe(OUTPUT_SUBJECT, cb=output_handler)
        self.handler_calls = 0
        self.handler_failures = []

        async def handler(msg):
            try:
                tenant_id, device_id = sensor_subject_scope(msg.subject)
                event = normalize_sensor_event(
                    msg.data,
                    expected_tenant_id=tenant_id,
                    expected_device_id=device_id,
                )

                async def publish(subject, normalized, headers):
                    return await self.js.publish(
                        subject,
                        json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode(),
                        headers=headers,
                    )

                await publish_admitted_event(self.inbox, event, publish)
                self.handler_calls += 1
                await msg.ack()
            except Exception as error:
                self.handler_failures.append(repr(error))
                await msg.nak()

        self.ingress_sub = await self.js.subscribe(
            self.subject,
            durable=f"replay_{uuid4().hex[:12]}",
            manual_ack=True,
            cb=handler,
        )
        await self.nc.flush()
        self.tmp = tempfile.TemporaryDirectory()
        self.spool_path = Path(self.tmp.name) / "events.sqlite"
        self.spool = OfflineEventSpool(self.spool_path)

    async def asyncTearDown(self):
        if hasattr(self, "spool"):
            self.spool.close()
            self.tmp.cleanup()
        if self.nc is not None:
            try:
                await self.ingress_sub.unsubscribe()
                await self.output_sub.unsubscribe()
                await self.js.delete_stream(self.stream)
            finally:
                await self.nc.close()
        if hasattr(self, "pool"):
            async with self.pool.acquire() as connection:
                await connection.execute("DELETE FROM sensor_event_inbox WHERE tenant_id=$1", self.tenant)
                await connection.execute("DELETE FROM tenant_devices WHERE tenant_id=$1", self.tenant)
                await connection.execute("DELETE FROM branches WHERE tenant_id=$1", self.tenant)
                await connection.execute("DELETE FROM users WHERE tenant_id=$1", self.tenant)
                await connection.execute("DELETE FROM tenants WHERE id=$1", self.tenant)
            await self.pool.close()

    async def test_offline_retry_post_publish_crash_and_central_duplicate_suppression(self):
        now = datetime.now(timezone.utc)
        payload = json.dumps({
            "schema_version": "1", "event_id": self.event_id,
            "tenant_id": self.tenant, "device_id": self.device,
            "site_id": self.site_id, "event_type": "TEMPERATURE",
            "occurred_at": (now - timedelta(minutes=1)).isoformat().replace("+00:00", "Z"),
            "protocol": "MQTT", "quality": "GOOD", "value": 24.5,
            "unit": "CELSIUS",
        }, sort_keys=True, separators=(",", ":")).encode()
        self.assertTrue(self.spool.enqueue(self.subject, payload, now=now))

        async def offline(*_args):
            raise ConnectionError("synthetic outage")

        first = await replay_once(self.spool, offline, owner="offline", now=now)
        self.assertEqual(first["retried"], 1)
        self.assertEqual(self.spool.state(self.event_id)["state"], "PENDING")

        crash_time = now + timedelta(seconds=2)
        claimed = self.spool.claim("crash-after-publish", now=crash_time, lease_seconds=1)
        self.assertEqual(len(claimed), 1)
        await self.js.publish(claimed[0].subject, claimed[0].payload, headers={"Nats-Msg-Id": claimed[0].event_id})
        first_output = await asyncio.wait_for(self.outputs.get(), timeout=5)
        self.assertEqual(first_output.subject, OUTPUT_SUBJECT)

        for _ in range(50):
            row = await self.pool.fetchrow(
                "SELECT publish_attempts,published_at FROM sensor_event_inbox WHERE tenant_id=$1 AND event_id=$2::uuid",
                self.tenant, self.event_id,
            )
            if row is not None and row["published_at"] is not None:
                break
            await asyncio.sleep(0.05)
        self.assertIsNotNone(row)
        self.assertEqual(row["publish_attempts"], 1)

        self.spool.close()
        self.spool = OfflineEventSpool(self.spool_path)
        await asyncio.sleep(1.1)

        async def online(subject, body, headers):
            return await self.js.publish(subject, body, headers=headers)

        replayed = await replay_once(
            self.spool,
            online,
            owner="after-restart",
            now=now + timedelta(seconds=4),
        )
        self.assertEqual(replayed["delivered"], 1)
        for _ in range(50):
            if self.handler_calls >= 2 or self.handler_failures:
                break
            await asyncio.sleep(0.05)
        self.assertEqual(self.handler_failures, [])
        self.assertEqual(self.handler_calls, 2)
        with self.assertRaises(asyncio.TimeoutError):
            await asyncio.wait_for(self.outputs.get(), timeout=0.5)

        row = await self.pool.fetchrow(
            "SELECT count(*) AS rows,max(publish_attempts) AS attempts FROM sensor_event_inbox WHERE tenant_id=$1 AND event_id=$2::uuid",
            self.tenant, self.event_id,
        )
        self.assertEqual(row["rows"], 1)
        self.assertEqual(row["attempts"], 1)
        state = self.spool.state(self.event_id)
        self.assertEqual(state["state"], "DELIVERED")
        self.assertEqual(state["attempts"], 3)
        if receipt_path := os.environ.get("HRB_OFFLINE_REPLAY_RECEIPT"):
            write_pass_receipt(receipt_path)


if __name__ == "__main__":
    unittest.main()

