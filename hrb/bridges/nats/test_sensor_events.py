import json
import unittest
from datetime import datetime, timezone

from sensor_events import (
    SensorEventError,
    normalize_sensor_event,
    sensor_subject_scope,
    validation_receipt,
)

NOW = datetime(2026, 10, 16, 10, 0, tzinfo=timezone.utc)


def event(**overrides):
    value = {
        "schema_version": "1",
        "event_id": "11111111-1111-4111-8111-111111111111",
        "tenant_id": "22222222-2222-4222-8222-222222222222",
        "device_id": "33333333-3333-4333-8333-333333333333",
        "site_id": 7,
        "event_type": "TEMPERATURE",
        "occurred_at": "2026-10-16T09:59:00+00:00",
        "protocol": "MQTT",
        "quality": "GOOD",
        "value": 24.5,
        "unit": "CELSIUS",
    }
    value.update(overrides)
    return json.dumps(value).encode()


class SensorEventContractTest(unittest.TestCase):
    def test_normalizes_timestamp_unit_quality_and_digest(self):
        result = normalize_sensor_event(event(), now=NOW)
        self.assertEqual(result["occurred_at"], "2026-10-16T09:59:00.000Z")
        self.assertEqual(result["unit"], "CELSIUS")
        self.assertEqual(result["quality"], "GOOD")
        self.assertFalse(result["delayed"])
        self.assertEqual(len(result["payload_sha256"]), 64)

    def test_rejects_unit_mismatch(self):
        with self.assertRaisesRegex(SensorEventError, "INVALID_UNIT_FOR_EVENT"):
            normalize_sensor_event(event(unit="KILOGRAM"), now=NOW)

    def test_boolean_is_not_numeric(self):
        with self.assertRaisesRegex(SensorEventError, "INVALID_VALUE_TYPE"):
            normalize_sensor_event(event(value=True), now=NOW)

    def test_rejects_nonfinite_json_numbers_before_database_admission(self):
        for value in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(value=value), self.assertRaisesRegex(
                SensorEventError, "NON_FINITE_VALUE"
            ):
                normalize_sensor_event(event(value=value), now=NOW)

        exponent_overflow = event().replace(b"24.5", b"1e999999")
        with self.assertRaisesRegex(SensorEventError, "NON_FINITE_VALUE"):
            normalize_sensor_event(exponent_overflow, now=NOW)

    def test_rejects_unbounded_numeric_values_before_jsonb_cast(self):
        with self.assertRaisesRegex(SensorEventError, "VALUE_OUT_OF_RANGE"):
            normalize_sensor_event(event(value=10**16), now=NOW)

    def test_requires_reason_for_uncertain_or_bad_quality(self):
        with self.assertRaisesRegex(SensorEventError, "QUALITY_REASON_REQUIRED"):
            normalize_sensor_event(event(quality="UNCERTAIN"), now=NOW)

    def test_rejects_future_clock_skew(self):
        with self.assertRaisesRegex(SensorEventError, "OCCURRED_AT_TOO_FAR_IN_FUTURE"):
            normalize_sensor_event(event(occurred_at="2026-10-16T10:06:00Z"), now=NOW)

    def test_marks_offline_event_delayed_without_dropping_it(self):
        result = normalize_sensor_event(event(occurred_at="2026-10-16T09:00:00Z"), now=NOW)
        self.assertTrue(result["delayed"])

    def test_requires_tenant_and_device_uuid(self):
        for field in ("tenant_id", "device_id"):
            with self.subTest(field=field), self.assertRaises(SensorEventError):
                normalize_sensor_event(event(**{field: "not-a-uuid"}), now=NOW)

    def test_binds_payload_tenant_and_device_to_ingress_subject(self):
        subject = (
            "hrb_ingress.sensor.v1."
            "22222222-2222-4222-8222-222222222222."
            "33333333-3333-4333-8333-333333333333"
        )
        tenant_id, device_id = sensor_subject_scope(subject)
        result = normalize_sensor_event(
            event(),
            now=NOW,
            expected_tenant_id=tenant_id,
            expected_device_id=device_id,
        )
        self.assertEqual(result["tenant_id"], tenant_id)
        with self.assertRaisesRegex(SensorEventError, "TENANT_SUBJECT_MISMATCH"):
            normalize_sensor_event(
                event(tenant_id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
                now=NOW,
                expected_tenant_id=tenant_id,
                expected_device_id=device_id,
            )

    def test_rejects_unscoped_ingress_subject(self):
        with self.assertRaisesRegex(SensorEventError, "INVALID_INGRESS_SUBJECT"):
            sensor_subject_scope("hrb_ingress.sensor.v1")

    def test_payload_digest_is_stable_across_redelivery_time(self):
        first = normalize_sensor_event(event(), now=NOW)
        later = normalize_sensor_event(
            event(),
            now=datetime(2026, 10, 16, 10, 4, tzinfo=timezone.utc),
        )
        self.assertNotEqual(first["received_at"], later["received_at"])
        self.assertEqual(first["payload_sha256"], later["payload_sha256"])

    def test_dlq_receipt_does_not_echo_raw_payload(self):
        raw = b'{"secret":"must-not-leak"}'
        receipt = validation_receipt(raw, SensorEventError("INVALID_JSON"))
        self.assertNotIn("secret", json.dumps(receipt))
        self.assertEqual(len(receipt["raw_sha256"]), 64)


if __name__ == "__main__":
    unittest.main()


