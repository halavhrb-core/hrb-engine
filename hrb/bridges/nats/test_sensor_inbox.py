import unittest

from sensor_events import SensorEventError
from sensor_inbox import InboxAdmission, existing_admission, publish_admitted_event


EVENT = {
    "event_id": "11111111-1111-4111-8111-111111111111",
    "device_id": "33333333-3333-4333-8333-333333333333",
    "payload_sha256": "a" * 64,
}


class SensorInboxDecisionTest(unittest.TestCase):
    def test_pending_duplicate_is_retried(self):
        result = existing_admission(
            {"device_id": EVENT["device_id"], "payload_sha256": "a" * 64, "published_at": None},
            EVENT,
        )
        self.assertEqual(result.state, "PENDING")

    def test_published_duplicate_is_suppressed(self):
        result = existing_admission(
            {"device_id": EVENT["device_id"], "payload_sha256": "a" * 64, "published_at": object()},
            EVENT,
        )
        self.assertEqual(result.state, "PUBLISHED")

    def test_event_id_reuse_with_other_bytes_fails_closed(self):
        with self.assertRaisesRegex(SensorEventError, "EVENT_ID_PAYLOAD_CONFLICT"):
            existing_admission(
                {"device_id": EVENT["device_id"], "payload_sha256": "b" * 64, "published_at": None},
                EVENT,
            )

    def test_event_id_reuse_with_other_device_fails_closed(self):
        with self.assertRaisesRegex(SensorEventError, "EVENT_ID_PAYLOAD_CONFLICT"):
            existing_admission(
                {"device_id": "44444444-4444-4444-8444-444444444444", "payload_sha256": "a" * 64, "published_at": None},
                EVENT,
            )

    def test_missing_conflict_row_is_infrastructure_failure(self):
        with self.assertRaisesRegex(RuntimeError, "INBOX_CONFLICT_ROW_MISSING"):
            existing_admission(None, EVENT)


class PublishAdmissionTest(unittest.IsolatedAsyncioTestCase):
    async def test_output_message_id_is_namespaced_away_from_ingress(self):
        class Inbox:
            async def admit(self, event):
                return InboxAdmission("INSERTED", event["event_id"])

            async def mark_publish_attempt(self, event):
                return None

            async def mark_published(self, event):
                return None

        calls = []

        async def publish(subject, event, headers):
            calls.append((subject, event, headers))

        self.assertTrue(await publish_admitted_event(Inbox(), EVENT, publish))
        self.assertEqual(
            calls[0][2]["Nats-Msg-Id"],
            "sensor-output.v1:" + EVENT["event_id"],
        )
        self.assertNotEqual(calls[0][2]["Nats-Msg-Id"], EVENT["event_id"])

    async def test_published_event_is_suppressed_without_publish_attempt(self):
        class Inbox:
            async def admit(self, event):
                return InboxAdmission("PUBLISHED", event["event_id"])

            async def mark_publish_attempt(self, event):
                raise AssertionError("must not retry")

            async def mark_published(self, event):
                raise AssertionError("must not remark")

        async def publish(*_args):
            raise AssertionError("must not publish")

        self.assertFalse(await publish_admitted_event(Inbox(), EVENT, publish))


if __name__ == "__main__":
    unittest.main()
