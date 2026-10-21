"""Fail-closed audit forwarding without exposing event payloads."""

from __future__ import annotations

import hashlib
from typing import Any, Awaitable, Callable


AsyncBytesAction = Callable[[bytes], Awaitable[Any]]
AsyncAction = Callable[[], Awaitable[Any]]
FailurePublisher = Callable[[dict[str, Any], dict[str, str]], Awaitable[Any]]


def audit_forward_failure_receipt(payload: bytes) -> dict[str, Any]:
    if not isinstance(payload, bytes):
        raise TypeError("AUDIT_PAYLOAD_BYTES_REQUIRED")
    return {
        "schema_version": 1,
        "error_code": "AUDIT_OBSERVER_FORWARD_FAILED",
        "payload_sha256": hashlib.sha256(payload).hexdigest(),
        "payload_bytes": len(payload),
    }


def audit_failure_message_id(payload: bytes) -> str:
    digest = audit_forward_failure_receipt(payload)["payload_sha256"]
    return f"audit-observer-failure.v1:{digest}"


async def route_audit_event(
    payload: bytes,
    *,
    forward: AsyncBytesAction,
    acknowledge: AsyncAction,
    publish_failure_receipt: FailurePublisher,
    retry: AsyncAction,
) -> bool:
    """Forward and ACK, or emit a digest-only receipt and NAK for retry."""
    try:
        await forward(payload)
        await acknowledge()
        return True
    except Exception:
        receipt = audit_forward_failure_receipt(payload)
        headers = {"Nats-Msg-Id": audit_failure_message_id(payload)}
        try:
            await publish_failure_receipt(receipt, headers)
        finally:
            await retry()
        return False
