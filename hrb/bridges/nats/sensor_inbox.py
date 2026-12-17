"""Tenant/device-admitted, long-horizon PostgreSQL inbox for sensor events."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

from sensor_events import OUTPUT_SUBJECT, SensorEventError, sensor_output_message_id


@dataclass(frozen=True)
class InboxAdmission:
    state: str
    event_id: str


def existing_admission(existing: Any, event: dict[str, Any]) -> InboxAdmission:
    if existing is None:
        raise RuntimeError("INBOX_CONFLICT_ROW_MISSING")
    if str(existing["device_id"]) != event["device_id"]:
        raise SensorEventError("EVENT_ID_PAYLOAD_CONFLICT")
    if str(existing["payload_sha256"]) != event["payload_sha256"]:
        raise SensorEventError("EVENT_ID_PAYLOAD_CONFLICT")
    state = "PUBLISHED" if existing["published_at"] is not None else "PENDING"
    return InboxAdmission(state, event["event_id"])


def _database_timestamp(event: dict[str, Any], field: str) -> datetime:
    """Bind an aware datetime to asyncpg without altering the event sent to NATS."""
    value = event.get(field)
    if not isinstance(value, str):
        raise SensorEventError(f"INVALID_{field.upper()}")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise SensorEventError(f"INVALID_{field.upper()}") from exc
    if parsed.tzinfo is None:
        raise SensorEventError(f"{field.upper()}_TIMEZONE_REQUIRED")
    return parsed.astimezone(timezone.utc)


class SensorEventInbox:
    def __init__(self, pool: Any):
        self.pool = pool

    @classmethod
    async def create(cls, database_url: str) -> "SensorEventInbox":
        if not database_url.startswith(("postgres://", "postgresql://")):
            raise RuntimeError("SENSOR_INBOX_DATABASE_URL_REQUIRED")
        import asyncpg

        pool = await asyncpg.create_pool(database_url, min_size=1, max_size=4, command_timeout=10)
        return cls(pool)

    async def close(self) -> None:
        await self.pool.close()

    async def admit(self, event: dict[str, Any]) -> InboxAdmission:
        async with self.pool.acquire() as connection:
            async with connection.transaction():
                device = await connection.fetchrow(
                    """
                    SELECT device.id
                    FROM tenant_devices AS device
                    JOIN tenants AS tenant
                      ON tenant.id = device.tenant_id
                     AND tenant.is_active = true
                    JOIN branches AS branch
                      ON branch.id = device.branch_id
                     AND branch.tenant_id = device.tenant_id
                     AND branch.is_active = true
                    WHERE device.tenant_id = $1
                      AND device.id = $2::uuid
                      AND device.branch_id = $3
                      AND device.archived_at IS NULL
                      AND ($4::uuid IS NULL OR device.zone_id = $4::uuid)
                    FOR SHARE OF device, tenant, branch
                    """,
                    event["tenant_id"],
                    event["device_id"],
                    event["site_id"],
                    event.get("zone_id"),
                )
                if device is None:
                    raise SensorEventError("REGISTERED_DEVICE_NOT_FOUND")

                inserted = await connection.fetchrow(
                    """
                    INSERT INTO sensor_event_inbox(
                      tenant_id,event_id,device_id,branch_id,zone_id,event_type,
                      occurred_at,received_at,protocol,quality,value,unit,delayed,payload_sha256
                    ) VALUES(
                      $1,$2::uuid,$3::uuid,$4,$5::uuid,$6,$7::timestamptz,$8::timestamptz,
                      $9,$10,$11::jsonb,$12,$13,$14
                    )
                    ON CONFLICT (tenant_id,event_id) DO NOTHING
                    RETURNING event_id
                    """,
                    event["tenant_id"], event["event_id"], event["device_id"],
                    event["site_id"], event.get("zone_id"), event["event_type"],
                    _database_timestamp(event, "occurred_at"),
                    _database_timestamp(event, "received_at"), event["protocol"],
                    event["quality"], json.dumps(event["value"]), event["unit"],
                    event["delayed"], event["payload_sha256"],
                )
                if inserted is not None:
                    return InboxAdmission("INSERTED", event["event_id"])

                existing = await connection.fetchrow(
                    """
                    SELECT device_id,payload_sha256,published_at
                    FROM sensor_event_inbox
                    WHERE tenant_id = $1 AND event_id = $2::uuid
                    FOR UPDATE
                    """,
                    event["tenant_id"], event["event_id"],
                )
                return existing_admission(existing, event)

    async def mark_publish_attempt(self, event: dict[str, Any]) -> None:
        result = await self.pool.execute(
            """
            UPDATE sensor_event_inbox
            SET publish_attempts = publish_attempts + 1,
                last_publish_attempt_at = now()
            WHERE tenant_id = $1 AND event_id = $2::uuid
              AND payload_sha256 = $3 AND published_at IS NULL
            """,
            event["tenant_id"], event["event_id"], event["payload_sha256"],
        )
        if result != "UPDATE 1":
            raise RuntimeError("SENSOR_INBOX_ATTEMPT_NOT_RECORDED")

    async def mark_published(self, event: dict[str, Any]) -> None:
        result = await self.pool.execute(
            """
            UPDATE sensor_event_inbox
            SET published_at = COALESCE(published_at, now())
            WHERE tenant_id = $1 AND event_id = $2::uuid
              AND payload_sha256 = $3 AND publish_attempts > 0
            """,
            event["tenant_id"], event["event_id"], event["payload_sha256"],
        )
        if result != "UPDATE 1":
            raise RuntimeError("SENSOR_INBOX_PUBLISH_NOT_RECORDED")


Publisher = Callable[[str, dict[str, Any], dict[str, str]], Awaitable[Any]]


async def publish_admitted_event(
    inbox: SensorEventInbox,
    event: dict[str, Any],
    publish: Publisher,
) -> bool:
    """Publish once after DB admission; return False for an already-published event."""
    admission = await inbox.admit(event)
    if admission.state == "PUBLISHED":
        return False
    await inbox.mark_publish_attempt(event)
    await publish(
        OUTPUT_SUBJECT,
        event,
        {"Nats-Msg-Id": sensor_output_message_id(event["event_id"])},
    )
    await inbox.mark_published(event)
    return True
