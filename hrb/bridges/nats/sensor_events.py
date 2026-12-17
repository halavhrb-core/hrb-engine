"""Strict, tenant-scoped sensor event contract for the HRB NATS bridge."""

from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

SCHEMA_VERSION = "1"
INGRESS_SUBJECT = "hrb_ingress.sensor.v1.*.*"
OUTPUT_SUBJECT = "hrb_events.sensor.v1"
DLQ_SUBJECT = "hrb_dlq.sensor.validation"
MAX_FUTURE_SKEW_SECONDS = 300
MAX_ABS_SENSOR_VALUE = 10**15

EVENT_RULES: dict[str, tuple[type, frozenset[str]]] = {
    "TEMPERATURE": ((int, float), frozenset({"CELSIUS", "FAHRENHEIT"})),
    "HUMIDITY": ((int, float), frozenset({"PERCENT_RH"})),
    "WEIGHT": ((int, float), frozenset({"KILOGRAM", "GRAM"})),
    "POWER": ((int, float), frozenset({"WATT"})),
    "MOTION": (bool, frozenset({"BOOLEAN"})),
    "ACCESS": (bool, frozenset({"BOOLEAN"})),
    "CONNECTIVITY": (bool, frozenset({"BOOLEAN"})),
}
PROTOCOLS = frozenset({"MQTT", "MODBUS", "ONVIF", "HTTP", "EDGE"})
QUALITIES = frozenset({"GOOD", "UNCERTAIN", "BAD"})
REQUIRED_KEYS = frozenset(
    {
        "schema_version",
        "event_id",
        "tenant_id",
        "device_id",
        "site_id",
        "event_type",
        "occurred_at",
        "protocol",
        "quality",
        "value",
        "unit",
    }
)
OPTIONAL_KEYS = frozenset({"zone_id", "quality_reason", "correlation_id"})


class SensorEventError(ValueError):
    """A fail-closed, non-sensitive validation error."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _reject_nonfinite_json_number(_value: str) -> None:
    raise SensorEventError("NON_FINITE_VALUE")


def _uuid(value: Any, field: str) -> str:
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError) as exc:
        raise SensorEventError(f"INVALID_{field.upper()}") from exc


def _utc_timestamp(value: Any) -> datetime:
    if not isinstance(value, str):
        raise SensorEventError("INVALID_OCCURRED_AT")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise SensorEventError("INVALID_OCCURRED_AT") from exc
    if parsed.tzinfo is None:
        raise SensorEventError("OCCURRED_AT_TIMEZONE_REQUIRED")
    return parsed.astimezone(timezone.utc)


def _iso_z(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _canonical_digest(value: dict[str, Any]) -> str:
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def raw_payload_digest(payload: bytes) -> str:
    """Return only a digest for DLQ evidence; raw device payloads are never mirrored."""
    return hashlib.sha256(payload).hexdigest()


def sensor_output_message_id(event_id: str) -> str:
    """Namespace normalized output IDs away from ingress IDs in the shared stream."""
    return f"sensor-output.v1:{_uuid(event_id, 'event_id')}"


def sensor_subject_scope(subject: str) -> tuple[str, str]:
    parts = subject.split(".")
    if len(parts) != 5 or parts[:3] != ["hrb_ingress", "sensor", "v1"]:
        raise SensorEventError("INVALID_INGRESS_SUBJECT")
    return _uuid(parts[3], "subject_tenant_id"), _uuid(parts[4], "subject_device_id")


def normalize_sensor_event(
    payload: bytes,
    *,
    now: datetime | None = None,
    expected_tenant_id: str | None = None,
    expected_device_id: str | None = None,
) -> dict[str, Any]:
    try:
        event = json.loads(payload, parse_constant=_reject_nonfinite_json_number)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise SensorEventError("INVALID_JSON") from exc
    if not isinstance(event, dict):
        raise SensorEventError("EVENT_OBJECT_REQUIRED")
    keys = frozenset(event)
    missing = REQUIRED_KEYS - keys
    if missing:
        raise SensorEventError("MISSING_REQUIRED_FIELD")
    if keys - REQUIRED_KEYS - OPTIONAL_KEYS:
        raise SensorEventError("UNKNOWN_FIELD")
    if event["schema_version"] != SCHEMA_VERSION:
        raise SensorEventError("UNSUPPORTED_SCHEMA_VERSION")

    event_type = str(event["event_type"]).upper()
    if event_type not in EVENT_RULES:
        raise SensorEventError("UNSUPPORTED_EVENT_TYPE")
    protocol = str(event["protocol"]).upper()
    if protocol not in PROTOCOLS:
        raise SensorEventError("UNSUPPORTED_PROTOCOL")
    quality = str(event["quality"]).upper()
    if quality not in QUALITIES:
        raise SensorEventError("INVALID_QUALITY")
    quality_reason = event.get("quality_reason")
    if quality != "GOOD" and (not isinstance(quality_reason, str) or not quality_reason.strip()):
        raise SensorEventError("QUALITY_REASON_REQUIRED")
    if quality_reason is not None and (not isinstance(quality_reason, str) or len(quality_reason) > 200):
        raise SensorEventError("INVALID_QUALITY_REASON")

    expected_type, allowed_units = EVENT_RULES[event_type]
    value = event["value"]
    if expected_type == (int, float):
        if isinstance(value, bool) or not isinstance(value, expected_type):
            raise SensorEventError("INVALID_VALUE_TYPE")
        if isinstance(value, float) and not math.isfinite(value):
            raise SensorEventError("NON_FINITE_VALUE")
        if abs(value) > MAX_ABS_SENSOR_VALUE:
            raise SensorEventError("VALUE_OUT_OF_RANGE")
    elif not isinstance(value, expected_type):
        raise SensorEventError("INVALID_VALUE_TYPE")
    unit = str(event["unit"]).upper()
    if unit not in allowed_units:
        raise SensorEventError("INVALID_UNIT_FOR_EVENT")

    site_id = event["site_id"]
    if isinstance(site_id, bool) or not isinstance(site_id, int) or site_id <= 0:
        raise SensorEventError("INVALID_SITE_ID")
    occurred_at = _utc_timestamp(event["occurred_at"])
    received_at = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    if (occurred_at - received_at).total_seconds() > MAX_FUTURE_SKEW_SECONDS:
        raise SensorEventError("OCCURRED_AT_TOO_FAR_IN_FUTURE")

    tenant_id = _uuid(event["tenant_id"], "tenant_id")
    device_id = _uuid(event["device_id"], "device_id")
    if expected_tenant_id is not None and tenant_id != _uuid(expected_tenant_id, "expected_tenant_id"):
        raise SensorEventError("TENANT_SUBJECT_MISMATCH")
    if expected_device_id is not None and device_id != _uuid(expected_device_id, "expected_device_id"):
        raise SensorEventError("DEVICE_SUBJECT_MISMATCH")

    normalized: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "event_id": _uuid(event["event_id"], "event_id"),
        "tenant_id": tenant_id,
        "device_id": device_id,
        "site_id": site_id,
        "event_type": event_type,
        "occurred_at": _iso_z(occurred_at),
        "received_at": _iso_z(received_at),
        "protocol": protocol,
        "quality": quality,
        "value": value,
        "unit": unit,
        "delayed": (received_at - occurred_at).total_seconds() > 300,
    }
    if event.get("zone_id") is not None:
        normalized["zone_id"] = _uuid(event["zone_id"], "zone_id")
    if quality_reason is not None:
        normalized["quality_reason"] = quality_reason.strip()
    if event.get("correlation_id") is not None:
        normalized["correlation_id"] = _uuid(event["correlation_id"], "correlation_id")
    # Delivery metadata changes on redelivery and must not change event identity.
    immutable_payload = {key: value for key, value in normalized.items() if key not in {"received_at", "delayed"}}
    normalized["payload_sha256"] = _canonical_digest(immutable_payload)
    return normalized


def validation_receipt(payload: bytes, error: SensorEventError) -> dict[str, str]:
    return {
        "error_code": error.code,
        "raw_sha256": raw_payload_digest(payload),
        "schema_version": SCHEMA_VERSION,
    }


