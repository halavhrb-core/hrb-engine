"""Durable local sensor-event spool for intermittent edge connectivity."""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from ipaddress import ip_address
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable
from urllib.parse import urlsplit

from sensor_events import normalize_sensor_event, sensor_subject_scope

LIVE_THRESHOLD_SECONDS = 300
DEFAULT_LEASE_SECONDS = 30
MAX_LEASE_SECONDS = 300
MAX_CLAIM_LIMIT = 1000
MAX_OWNER_LENGTH = 128
DEFAULT_RETRY_BASE_SECONDS = 2
DEFAULT_RETRY_MAX_SECONDS = 300


class SpoolConflictError(ValueError):
    """The same event id was reused with different bytes or routing."""


def validate_disposable_nats_url(value: str) -> str:
    """Require an explicit numeric loopback NATS endpoint for synthetic replay."""
    if not isinstance(value, str) or not value or len(value) > 512:
        raise ValueError("DISPOSABLE_NATS_LOOPBACK_REQUIRED")
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError as error:
        raise ValueError("DISPOSABLE_NATS_LOOPBACK_REQUIRED") from error
    if (
        parsed.scheme != "nats"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
        or parsed.hostname is None
        or port is None
    ):
        raise ValueError("DISPOSABLE_NATS_LOOPBACK_REQUIRED")
    try:
        address = ip_address(parsed.hostname)
    except ValueError as error:
        raise ValueError("DISPOSABLE_NATS_LOOPBACK_REQUIRED") from error
    if not address.is_loopback:
        raise ValueError("DISPOSABLE_NATS_LOOPBACK_REQUIRED")
    return value


@dataclass(frozen=True)
class ClaimedEvent:
    event_id: str
    subject: str
    payload: bytes
    attempts: int
    freshness: str


def _epoch(value: datetime | None = None) -> float:
    return (value or datetime.now(timezone.utc)).astimezone(timezone.utc).timestamp()


def _occurred_at(payload: bytes) -> datetime:
    value = json.loads(payload)["occurred_at"]
    parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("OCCURRED_AT_TIMEZONE_REQUIRED")
    return parsed.astimezone(timezone.utc)


def classify_freshness(payload: bytes, *, now: datetime | None = None) -> str:
    age = _epoch(now) - _occurred_at(payload).timestamp()
    return "LIVE" if age <= LIVE_THRESHOLD_SECONDS else "STALE"


class OfflineEventSpool:
    def __init__(self, path: str | Path):
        self.path = str(path)
        self.db = sqlite3.connect(self.path, isolation_level=None, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("PRAGMA busy_timeout=10000")
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS sensor_event_spool (
                event_id TEXT PRIMARY KEY,
                subject TEXT NOT NULL,
                payload BLOB NOT NULL,
                payload_sha256 TEXT NOT NULL,
                state TEXT NOT NULL CHECK (state IN ('PENDING','IN_FLIGHT','DELIVERED')),
                attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
                available_at REAL NOT NULL,
                lease_owner TEXT,
                lease_until REAL,
                enqueued_at REAL NOT NULL,
                delivered_at REAL,
                last_error_code TEXT
            );
            CREATE INDEX IF NOT EXISTS sensor_event_spool_ready
            ON sensor_event_spool(state, available_at, enqueued_at);
            """
        )
        self._secure_files()

    def _secure_files(self) -> None:
        """Restrict the database and live WAL sidecars to the service account."""
        if self.path == ":memory:":
            return
        flags = os.O_RDONLY | getattr(os, "O_CLOEXEC", 0) | getattr(os, "O_NOFOLLOW", 0)
        for suffix in ("", "-wal", "-shm"):
            try:
                descriptor = os.open(self.path + suffix, flags)
            except FileNotFoundError:
                continue
            try:
                os.fchmod(descriptor, 0o600)
            finally:
                os.close(descriptor)

    def close(self) -> None:
        self.db.close()

    def enqueue(self, subject: str, payload: bytes, *, now: datetime | None = None) -> bool:
        tenant_id, device_id = sensor_subject_scope(subject)
        event = normalize_sensor_event(
            payload,
            now=now,
            expected_tenant_id=tenant_id,
            expected_device_id=device_id,
        )
        digest = hashlib.sha256(payload).hexdigest()
        timestamp = _epoch(now)
        self.db.execute("BEGIN IMMEDIATE")
        try:
            existing = self.db.execute(
                "SELECT subject, payload_sha256 FROM sensor_event_spool WHERE event_id = ?",
                (event["event_id"],),
            ).fetchone()
            if existing is not None:
                if existing["subject"] != subject or existing["payload_sha256"] != digest:
                    raise SpoolConflictError("EVENT_ID_PAYLOAD_CONFLICT")
                self.db.execute("COMMIT")
                self._secure_files()
                return False
            self.db.execute(
                """
                INSERT INTO sensor_event_spool(
                    event_id, subject, payload, payload_sha256, state,
                    attempts, available_at, enqueued_at
                ) VALUES (?, ?, ?, ?, 'PENDING', 0, ?, ?)
                """,
                (event["event_id"], subject, payload, digest, timestamp, timestamp),
            )
            self.db.execute("COMMIT")
            self._secure_files()
            return True
        except Exception:
            self.db.execute("ROLLBACK")
            raise

    def claim(
        self,
        owner: str,
        *,
        limit: int = 100,
        lease_seconds: int = DEFAULT_LEASE_SECONDS,
        now: datetime | None = None,
    ) -> list[ClaimedEvent]:
        if (
            not isinstance(owner, str)
            or not owner
            or len(owner) > MAX_OWNER_LENGTH
            or isinstance(limit, bool)
            or not isinstance(limit, int)
            or limit <= 0
            or limit > MAX_CLAIM_LIMIT
            or isinstance(lease_seconds, bool)
            or not isinstance(lease_seconds, int)
            or lease_seconds <= 0
            or lease_seconds > MAX_LEASE_SECONDS
        ):
            raise ValueError("INVALID_CLAIM")
        timestamp = _epoch(now)
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self.db.execute(
                """
                UPDATE sensor_event_spool
                SET state = 'PENDING', lease_owner = NULL, lease_until = NULL
                WHERE state = 'IN_FLIGHT' AND lease_until <= ?
                """,
                (timestamp,),
            )
            rows = self.db.execute(
                """
                SELECT event_id, subject, payload, attempts
                FROM sensor_event_spool
                WHERE state = 'PENDING' AND available_at <= ?
                ORDER BY enqueued_at, event_id
                LIMIT ?
                """,
                (timestamp, limit),
            ).fetchall()
            ids = [row["event_id"] for row in rows]
            if ids:
                placeholders = ",".join("?" for _ in ids)
                self.db.execute(
                    f"""
                    UPDATE sensor_event_spool
                    SET state = 'IN_FLIGHT', lease_owner = ?, lease_until = ?, attempts = attempts + 1
                    WHERE event_id IN ({placeholders}) AND state = 'PENDING'
                    """,
                    (owner, timestamp + lease_seconds, *ids),
                )
            self.db.execute("COMMIT")
        except Exception:
            self.db.execute("ROLLBACK")
            raise
        self._secure_files()
        return [
            ClaimedEvent(
                event_id=row["event_id"],
                subject=row["subject"],
                payload=bytes(row["payload"]),
                attempts=row["attempts"] + 1,
                freshness=classify_freshness(bytes(row["payload"]), now=now),
            )
            for row in rows
        ]

    def mark_delivered(self, event_id: str, owner: str, *, now: datetime | None = None) -> bool:
        timestamp = _epoch(now)
        result = self.db.execute(
            """
            UPDATE sensor_event_spool
            SET state = 'DELIVERED', delivered_at = ?, lease_owner = NULL,
                lease_until = NULL, last_error_code = NULL
            WHERE event_id = ? AND state = 'IN_FLIGHT' AND lease_owner = ?
              AND lease_until > ?
            """,
            (timestamp, event_id, owner, timestamp),
        )
        self._secure_files()
        return result.rowcount == 1

    def mark_retry(
        self,
        event_id: str,
        owner: str,
        error_code: str,
        *,
        now: datetime | None = None,
        base_seconds: int = DEFAULT_RETRY_BASE_SECONDS,
        max_seconds: int = DEFAULT_RETRY_MAX_SECONDS,
    ) -> float:
        if not error_code or len(error_code) > 100:
            raise ValueError("INVALID_ERROR_CODE")
        if base_seconds <= 0 or max_seconds <= 0 or base_seconds > max_seconds:
            raise ValueError("INVALID_RETRY_POLICY")
        self.db.execute("BEGIN IMMEDIATE")
        try:
            timestamp = _epoch(now)
            row = self.db.execute(
                """
                SELECT attempts FROM sensor_event_spool
                WHERE event_id = ? AND state = 'IN_FLIGHT' AND lease_owner = ?
                  AND lease_until > ?
                """,
                (event_id, owner, timestamp),
            ).fetchone()
            if row is None:
                raise ValueError("LEASE_NOT_OWNED")
            exponent = min(20, max(0, row["attempts"] - 1))
            delay = min(max_seconds, base_seconds * (2 ** exponent))
            result = self.db.execute(
                """
                UPDATE sensor_event_spool
                SET state = 'PENDING', available_at = ?, lease_owner = NULL,
                    lease_until = NULL, last_error_code = ?
                WHERE event_id = ? AND state = 'IN_FLIGHT' AND lease_owner = ?
                  AND lease_until > ?
                """,
                (timestamp + delay, error_code, event_id, owner, timestamp),
            )
            if result.rowcount != 1:
                raise ValueError("LEASE_NOT_OWNED")
            self.db.execute("COMMIT")
        except Exception:
            self.db.execute("ROLLBACK")
            raise
        self._secure_files()
        return float(delay)

    def purge_delivered(
        self,
        *,
        retain_seconds: int,
        limit: int = 1000,
        now: datetime | None = None,
    ) -> int:
        """Delete a bounded batch of old delivery receipts, never queued work."""
        if retain_seconds <= 0 or limit <= 0 or limit > 10_000:
            raise ValueError("INVALID_PURGE_POLICY")
        cutoff = _epoch(now) - retain_seconds
        self.db.execute("BEGIN IMMEDIATE")
        try:
            rows = self.db.execute(
                """
                SELECT event_id
                FROM sensor_event_spool
                WHERE state = 'DELIVERED' AND delivered_at IS NOT NULL AND delivered_at <= ?
                ORDER BY delivered_at, event_id
                LIMIT ?
                """,
                (cutoff, limit),
            ).fetchall()
            ids = [row["event_id"] for row in rows]
            if ids:
                placeholders = ",".join("?" for _ in ids)
                result = self.db.execute(
                    f"""
                    DELETE FROM sensor_event_spool
                    WHERE state = 'DELIVERED' AND event_id IN ({placeholders})
                    """,
                    ids,
                )
                if result.rowcount != len(ids):
                    raise RuntimeError("PURGE_COUNT_MISMATCH")
            self.db.execute("COMMIT")
        except Exception:
            self.db.execute("ROLLBACK")
            raise
        self._secure_files()
        return len(ids)

    def state(self, event_id: str) -> dict[str, Any] | None:
        row = self.db.execute(
            """
            SELECT event_id, state, attempts, available_at, lease_owner,
                   lease_until, delivered_at, last_error_code
            FROM sensor_event_spool WHERE event_id = ?
            """,
            (event_id,),
        ).fetchone()
        return dict(row) if row is not None else None


Publisher = Callable[[str, bytes, dict[str, str]], Awaitable[Any]]


async def replay_once(
    spool: OfflineEventSpool,
    publish: Publisher,
    *,
    owner: str,
    now: datetime | None = None,
    limit: int = 100,
) -> dict[str, int]:
    receipt = {"claimed": 0, "delivered": 0, "retried": 0, "live": 0, "stale": 0}
    for item in spool.claim(owner, limit=limit, now=now):
        receipt["claimed"] += 1
        receipt[item.freshness.lower()] += 1
        try:
            await publish(item.subject, item.payload, {"Nats-Msg-Id": item.event_id})
        except Exception:
            spool.mark_retry(item.event_id, owner, "PUBLISH_FAILED", now=now)
            receipt["retried"] += 1
        else:
            if not spool.mark_delivered(item.event_id, owner, now=now):
                raise RuntimeError("DELIVERY_LEASE_LOST")
            receipt["delivered"] += 1
    return receipt


