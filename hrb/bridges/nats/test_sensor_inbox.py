import unittest

from sensor_events import SensorEventError
from sensor_inbox import existing_admission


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


if __name__ == "__main__":
    unittest.main()
