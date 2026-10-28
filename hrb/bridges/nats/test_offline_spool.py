import asyncio
import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from offline_spool import (
    OfflineEventSpool,
    SpoolConflictError,
    replay_once,
    validate_disposable_nats_url,
)

NOW = datetime(2026, 10, 16, 11, 0, tzinfo=timezone.utc)
TENANT = "22222222-2222-4222-8222-222222222222"
DEVICE = "33333333-3333-4333-8333-333333333333"
SUBJECT = f"hrb_ingress.sensor.v1.{TENANT}.{DEVICE}"


def payload(event_id="11111111-1111-4111-8111-111111111111", occurred_at="2026-10-16T10:59:00Z", value=24.5):
    return json.dumps({
        "schema_version": "1", "event_id": event_id,
        "tenant_id": TENANT, "device_id": DEVICE, "site_id": 7,
        "event_type": "TEMPERATURE", "occurred_at": occurred_at,
        "protocol": "MQTT", "quality": "GOOD", "value": value,
        "unit": "CELSIUS",
    }).encode()


class OfflineSpoolTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "events.sqlite"
        self.spool = OfflineEventSpool(self.path)

    def tearDown(self):
        self.spool.close()
        self.tmp.cleanup()

    def test_disposable_nats_url_requires_numeric_loopback(self):
        self.assertEqual(
            validate_disposable_nats_url("nats://127.0.0.1:4222"),
            "nats://127.0.0.1:4222",
        )
        self.assertEqual(
            validate_disposable_nats_url("nats://[::1]:4222"),
            "nats://[::1]:4222",
        )
        rejected = (
            "nats://localhost:4222",
            "nats://10.0.0.5:4222",
            "nats://user:pass@127.0.0.1:4222",
            "http://127.0.0.1:4222",
            "nats://127.0.0.1",
            "nats://127.0.0.1:4222/stream",
            "nats://127.0.0.1:4222?token=secret",
        )
        for value in rejected:
            with self.subTest(value=value):
                with self.assertRaisesRegex(ValueError, "DISPOSABLE_NATS_LOOPBACK_REQUIRED"):
                    validate_disposable_nats_url(value)

    def test_restart_preserves_pending_event(self):
        self.assertTrue(self.spool.enqueue(SUBJECT, payload(), now=NOW))
        live_files = [self.path, Path(str(self.path) + "-wal"), Path(str(self.path) + "-shm")]
        self.assertTrue(all((os.stat(path).st_mode & 0o777) == 0o600 for path in live_files if path.exists()))
        self.spool.close()
        self.spool = OfflineEventSpool(self.path)
        claimed = self.spool.claim("after-restart", now=NOW)
        self.assertEqual([event.event_id for event in claimed], ["11111111-1111-4111-8111-111111111111"])
        self.assertEqual(os.stat(self.path).st_mode & 0o777, 0o600)

    def test_same_event_is_idempotent_but_conflicting_bytes_fail(self):
        self.assertTrue(self.spool.enqueue(SUBJECT, payload(), now=NOW))
        self.assertFalse(self.spool.enqueue(SUBJECT, payload(), now=NOW))
        with self.assertRaisesRegex(SpoolConflictError, "EVENT_ID_PAYLOAD_CONFLICT"):
            self.spool.enqueue(SUBJECT, payload(value=30), now=NOW)

    def test_two_workers_cannot_claim_the_same_event(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        second = OfflineEventSpool(self.path)
        try:
            first_claim = self.spool.claim("worker-a", now=NOW)
            second_claim = second.claim("worker-b", now=NOW)
        finally:
            second.close()
        self.assertEqual(len(first_claim), 1)
        self.assertEqual(second_claim, [])

    def test_expired_lease_is_reclaimed_after_process_loss(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        self.assertEqual(len(self.spool.claim("dead-worker", now=NOW, lease_seconds=10)), 1)
        later = NOW + timedelta(seconds=11)
        claimed = self.spool.claim("replacement", now=later)
        self.assertEqual(len(claimed), 1)
        self.assertEqual(claimed[0].attempts, 2)

    def test_claim_bounds_prevent_indefinite_or_oversized_work_ownership(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        invalid = (
            {"owner": "x" * 129},
            {"owner": 123},
            {"owner": "worker", "limit": 0},
            {"owner": "worker", "limit": 1001},
            {"owner": "worker", "limit": True},
            {"owner": "worker", "lease_seconds": 0},
            {"owner": "worker", "lease_seconds": 301},
            {"owner": "worker", "lease_seconds": 1.5},
        )
        for arguments in invalid:
            with self.subTest(arguments=arguments):
                with self.assertRaisesRegex(ValueError, "INVALID_CLAIM"):
                    self.spool.claim(now=NOW, **arguments)
                self.assertEqual(
                    self.spool.state("11111111-1111-4111-8111-111111111111")["state"],
                    "PENDING",
                )

        claimed = self.spool.claim("worker", limit=1000, lease_seconds=300, now=NOW)
        self.assertEqual(len(claimed), 1)

    def test_expired_worker_cannot_complete_or_reschedule_event(self):
        delivered_id = "12121212-1212-4212-8212-121212121212"
        retry_id = "34343434-3434-4434-8434-343434343434"
        self.spool.enqueue(SUBJECT, payload(delivered_id), now=NOW)
        self.spool.enqueue(SUBJECT, payload(retry_id), now=NOW)
        self.assertEqual(
            len(self.spool.claim("expired-worker", now=NOW, lease_seconds=1)),
            2,
        )
        after_expiry = NOW + timedelta(seconds=2)

        self.assertFalse(
            self.spool.mark_delivered(delivered_id, "expired-worker", now=after_expiry)
        )
        with self.assertRaisesRegex(ValueError, "LEASE_NOT_OWNED"):
            self.spool.mark_retry(
                retry_id,
                "expired-worker",
                "PUBLISH_FAILED",
                now=after_expiry,
            )

        self.assertEqual(self.spool.state(delivered_id)["state"], "IN_FLIGHT")
        self.assertEqual(self.spool.state(retry_id)["state"], "IN_FLIGHT")
        reclaimed = self.spool.claim("replacement", now=after_expiry)
        self.assertEqual({event.event_id for event in reclaimed}, {delivered_id, retry_id})

    def test_marks_old_offline_event_stale_and_recent_event_live(self):
        old_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        self.spool.enqueue(SUBJECT, payload(old_id, "2026-10-16T09:00:00Z"), now=NOW)
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        freshness = {event.event_id: event.freshness for event in self.spool.claim("worker", now=NOW)}
        self.assertEqual(freshness[old_id], "STALE")
        self.assertEqual(freshness["11111111-1111-4111-8111-111111111111"], "LIVE")

    def test_subject_payload_tenant_mismatch_never_enters_spool(self):
        wrong = payload().replace(TENANT.encode(), b"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
        with self.assertRaisesRegex(ValueError, "TENANT_SUBJECT_MISMATCH"):
            self.spool.enqueue(SUBJECT, wrong, now=NOW)
        self.assertIsNone(self.spool.state("11111111-1111-4111-8111-111111111111"))

    def test_retry_exponent_is_bounded_for_corrupt_attempt_counter(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        self.spool.claim("worker", now=NOW)
        self.spool.db.execute(
            "UPDATE sensor_event_spool SET attempts = 1000000 WHERE event_id = ?",
            ("11111111-1111-4111-8111-111111111111",),
        )
        delay = self.spool.mark_retry(
            "11111111-1111-4111-8111-111111111111",
            "worker",
            "PUBLISH_FAILED",
            now=NOW,
        )
        self.assertEqual(delay, 300.0)

    def test_retry_policy_validation_does_not_release_lease(self):
        event_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        self.spool.enqueue(SUBJECT, payload(event_id), now=NOW)
        self.spool.claim("worker", now=NOW)
        with self.assertRaisesRegex(ValueError, "INVALID_RETRY_POLICY"):
            self.spool.mark_retry(event_id, "worker", "PUBLISH_FAILED", now=NOW, base_seconds=10, max_seconds=5)
        state = self.spool.state(event_id)
        self.assertEqual(state["state"], "IN_FLIGHT")
        self.assertEqual(state["lease_owner"], "worker")

    def test_purge_removes_only_expired_delivered_receipts(self):
        delivered_id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
        pending_id = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
        self.spool.enqueue(SUBJECT, payload(delivered_id), now=NOW)
        self.spool.claim("worker", now=NOW)
        self.assertTrue(self.spool.mark_delivered(delivered_id, "worker", now=NOW))
        self.spool.enqueue(SUBJECT, payload(pending_id), now=NOW)

        removed = self.spool.purge_delivered(retain_seconds=60, now=NOW + timedelta(seconds=61))

        self.assertEqual(removed, 1)
        self.assertIsNone(self.spool.state(delivered_id))
        self.assertEqual(self.spool.state(pending_id)["state"], "PENDING")

    def test_purge_batch_is_bounded(self):
        ids = [
            "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            "ffffffff-ffff-4fff-8fff-ffffffffffff",
        ]
        for event_id in ids:
            self.spool.enqueue(SUBJECT, payload(event_id), now=NOW)
            self.spool.claim("worker", now=NOW)
            self.assertTrue(self.spool.mark_delivered(event_id, "worker", now=NOW))

        self.assertEqual(self.spool.purge_delivered(retain_seconds=60, limit=1, now=NOW + timedelta(seconds=61)), 1)
        self.assertEqual(sum(self.spool.state(event_id) is not None for event_id in ids), 1)

    def test_invalid_purge_policy_is_rejected(self):
        for retain_seconds, limit in ((0, 1), (-1, 1), (60, 0), (60, 10_001)):
            with self.subTest(retain_seconds=retain_seconds, limit=limit):
                with self.assertRaisesRegex(ValueError, "INVALID_PURGE_POLICY"):
                    self.spool.purge_delivered(retain_seconds=retain_seconds, limit=limit, now=NOW)


class OfflineReplayTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.spool = OfflineEventSpool(Path(self.tmp.name) / "events.sqlite")

    async def asyncTearDown(self):
        self.spool.close()
        self.tmp.cleanup()

    async def test_successful_replay_keeps_message_id_and_delivery_receipt(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)
        calls = []

        async def publish(subject, body, headers):
            calls.append((subject, body, headers))

        receipt = await replay_once(self.spool, publish, owner="worker", now=NOW)
        self.assertEqual(receipt, {"claimed": 1, "delivered": 1, "retried": 0, "live": 1, "stale": 0})
        self.assertEqual(calls[0][2]["Nats-Msg-Id"], "11111111-1111-4111-8111-111111111111")
        self.assertEqual(self.spool.state("11111111-1111-4111-8111-111111111111")["state"], "DELIVERED")

    async def test_publish_failure_returns_event_with_bounded_backoff(self):
        self.spool.enqueue(SUBJECT, payload(), now=NOW)

        async def fail(*_args):
            raise ConnectionError("offline")

        receipt = await replay_once(self.spool, fail, owner="worker", now=NOW)
        state = self.spool.state("11111111-1111-4111-8111-111111111111")
        self.assertEqual(receipt["retried"], 1)
        self.assertEqual(state["state"], "PENDING")
        self.assertEqual(state["attempts"], 1)
        self.assertEqual(state["last_error_code"], "PUBLISH_FAILED")
        self.assertEqual(self.spool.claim("too-early", now=NOW), [])
        self.assertEqual(len(self.spool.claim("after-backoff", now=NOW + timedelta(seconds=2))), 1)


if __name__ == "__main__":
    unittest.main()


