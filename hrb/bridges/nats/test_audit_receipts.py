import unittest

from audit_receipts import (
    audit_failure_message_id,
    audit_forward_failure_receipt,
    route_audit_event,
)


class AuditReceiptTest(unittest.TestCase):
    def test_receipt_is_digest_only(self):
        payload = b'{"token":"must-not-leak"}'
        receipt = audit_forward_failure_receipt(payload)
        self.assertEqual(receipt["error_code"], "AUDIT_OBSERVER_FORWARD_FAILED")
        self.assertEqual(receipt["payload_bytes"], len(payload))
        self.assertEqual(len(receipt["payload_sha256"]), 64)
        self.assertNotIn("must-not-leak", repr(receipt))
        self.assertNotIn("raw", receipt)

    def test_message_id_is_deterministic_and_namespaced(self):
        first = audit_failure_message_id(b"same")
        self.assertEqual(first, audit_failure_message_id(b"same"))
        self.assertTrue(first.startswith("audit-observer-failure.v1:"))
        self.assertNotEqual(first, audit_failure_message_id(b"different"))

    def test_non_bytes_payload_fails_closed(self):
        with self.assertRaisesRegex(TypeError, "AUDIT_PAYLOAD_BYTES_REQUIRED"):
            audit_forward_failure_receipt("not-bytes")


class AuditRouteTest(unittest.IsolatedAsyncioTestCase):
    async def test_success_forwards_then_acknowledges(self):
        calls = []

        async def forward(payload):
            calls.append(("forward", payload))

        async def acknowledge():
            calls.append(("ack",))

        async def failure(*_args):
            raise AssertionError("failure receipt must not be emitted")

        async def retry():
            raise AssertionError("successful event must not be retried")

        self.assertTrue(
            await route_audit_event(
                b"event",
                forward=forward,
                acknowledge=acknowledge,
                publish_failure_receipt=failure,
                retry=retry,
            )
        )
        self.assertEqual(calls, [("forward", b"event"), ("ack",)])

    async def test_forward_failure_emits_digest_and_retries_without_ack(self):
        calls = []

        async def forward(_payload):
            calls.append(("forward",))
            raise RuntimeError("transport unavailable")

        async def acknowledge():
            raise AssertionError("failed event must not be acknowledged")

        async def failure(receipt, headers):
            calls.append(("receipt", receipt, headers))

        async def retry():
            calls.append(("nak",))

        self.assertFalse(
            await route_audit_event(
                b"private-event",
                forward=forward,
                acknowledge=acknowledge,
                publish_failure_receipt=failure,
                retry=retry,
            )
        )
        self.assertEqual([entry[0] for entry in calls], ["forward", "receipt", "nak"])
        self.assertNotIn("private-event", repr(calls[1]))
        self.assertTrue(calls[1][2]["Nats-Msg-Id"].startswith("audit-observer-failure.v1:"))

    async def test_dlq_failure_still_requests_retry(self):
        calls = []

        async def forward(_payload):
            raise RuntimeError("forward failed")

        async def acknowledge():
            raise AssertionError("must not acknowledge")

        async def failure(_receipt, _headers):
            raise RuntimeError("dlq failed")

        async def retry():
            calls.append("nak")

        with self.assertRaisesRegex(RuntimeError, "dlq failed"):
            await route_audit_event(
                b"event",
                forward=forward,
                acknowledge=acknowledge,
                publish_failure_receipt=failure,
                retry=retry,
            )
        self.assertEqual(calls, ["nak"])


if __name__ == "__main__":
    unittest.main()
