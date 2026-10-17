"""Fail-closed contract for one HRB orchestration workspace.

This module does not execute business actions. It validates the component
inventory, routes bounded work, provides owner leases, and chains evidence.
"""
from __future__ import annotations

import hashlib
import json
from copy import deepcopy

SCHEMA = "hrb.orchestration-workspace.v1"
MODES = {"DETERMINISTIC", "AI_ASSISTED"}
SPECIALIST_REASONS = {"DISTINCT_KNOWLEDGE", "DISTINCT_PERMISSION", "DISTINCT_LOAD"}
AI_DENIED_ACTIONS = {
    "DEPLOY",
    "GRANT_PERMISSION",
    "FINANCIAL_POSTING",
    "CUSTOMER_WRITE",
    "SEND_MESSAGE",
    "PUBLISH_CONTENT",
}


class WorkspaceError(ValueError):
    pass


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def validate_workspace(workspace, agent_registry):
    if workspace.get("schema") != SCHEMA:
        raise WorkspaceError("INVALID_SCHEMA")
    if workspace.get("workspace_id") != "hrb-core":
        raise WorkspaceError("INVALID_WORKSPACE")
    coordinator = workspace.get("coordinator")
    if not isinstance(coordinator, dict) or coordinator.get("id") != "coordinator":
        raise WorkspaceError("SINGLE_COORDINATOR_REQUIRED")
    if coordinator.get("count") != 1:
        raise WorkspaceError("SINGLE_COORDINATOR_REQUIRED")

    components = workspace.get("components")
    if not isinstance(components, list) or not components:
        raise WorkspaceError("COMPONENTS_REQUIRED")
    ids = [item.get("id") for item in components]
    sequences = [item.get("sequence") for item in components]
    if len(ids) != len(set(ids)) or any(not value for value in ids):
        raise WorkspaceError("DUPLICATE_COMPONENT")
    if sequences != list(range(1, len(components) + 1)):
        raise WorkspaceError("NON_CONTIGUOUS_COMPONENT_SEQUENCE")
    for item in components:
        if item.get("status") not in {"LINKED", "BLOCKED"}:
            raise WorkspaceError("INVALID_COMPONENT_STATUS")
        link = item.get("link", "")
        if not isinstance(link, str) or not (
            link.startswith("https://github.com/halavhrb-core/hrb-engine/")
            or link.startswith("https://hrb.it.com")
        ):
            raise WorkspaceError("UNAPPROVED_COMPONENT_LINK")
        if any(key in item for key in ("secret", "token", "password", "credential")):
            raise WorkspaceError("INLINE_SECRET_DENIED")

    registered = {agent.get("id"): agent for agent in agent_registry.get("agents", [])}
    if "coordinator" not in registered:
        raise WorkspaceError("COORDINATOR_NOT_REGISTERED")
    specialists = workspace.get("specialists", [])
    specialist_ids = [item.get("agent_id") for item in specialists]
    if len(specialist_ids) != len(set(specialist_ids)):
        raise WorkspaceError("DUPLICATE_SPECIALIST")
    for item in specialists:
        agent_id = item.get("agent_id")
        if agent_id == "coordinator" or agent_id not in registered:
            raise WorkspaceError("UNKNOWN_SPECIALIST")
        if item.get("reason") not in SPECIALIST_REASONS:
            raise WorkspaceError("SPECIALIST_JUSTIFICATION_REQUIRED")
        if item.get("scope") != registered[agent_id].get("domain"):
            raise WorkspaceError("SPECIALIST_SCOPE_MISMATCH")

    policy = workspace.get("policy", {})
    if policy.get("target_agent_count") is not None:
        raise WorkspaceError("AGENT_COUNT_TARGET_DENIED")
    if policy.get("self_training") is not False:
        raise WorkspaceError("SELF_TRAINING_DENIED")
    if policy.get("permission_expansion") is not False:
        raise WorkspaceError("PERMISSION_EXPANSION_DENIED")
    if policy.get("evidence_memory") != "APPEND_ONLY_HASH_CHAIN":
        raise WorkspaceError("INVALID_EVIDENCE_MEMORY")
    if policy.get("independent_review") is not True:
        raise WorkspaceError("INDEPENDENT_REVIEW_REQUIRED")
    return {
        "workspace_id": workspace["workspace_id"],
        "component_count": len(components),
        "specialist_count": len(specialists),
        "coordinator_count": 1,
        "valid": True,
    }


def route_work(item):
    action = item.get("action")
    if not isinstance(action, str) or not action:
        raise WorkspaceError("ACTION_REQUIRED")
    requested_mode = item.get("mode", "DETERMINISTIC")
    if requested_mode not in MODES:
        raise WorkspaceError("INVALID_MODE")
    if requested_mode == "AI_ASSISTED" and action in AI_DENIED_ACTIONS:
        raise WorkspaceError("AI_ACTION_DENIED")
    if requested_mode == "AI_ASSISTED" and item.get("external_processing_approved") is not True:
        raise WorkspaceError("AI_APPROVAL_REQUIRED")
    return {
        "mode": requested_mode,
        "action": action,
        "business_execution": False if requested_mode == "AI_ASSISTED" else bool(item.get("business_execution", False)),
        "permission_expansion": False,
    }


def claim_work(queue, owner, now_epoch, lease_seconds=300):
    if not owner or not isinstance(owner, str):
        raise WorkspaceError("OWNER_REQUIRED")
    if type(now_epoch) not in (int, float) or type(lease_seconds) is not int or not 30 <= lease_seconds <= 3600:
        raise WorkspaceError("INVALID_LEASE")
    result = deepcopy(queue)
    seen = set()
    for item in result:
        key = item.get("idempotency_key")
        if not key or key in seen:
            raise WorkspaceError("DUPLICATE_IDEMPOTENCY_KEY")
        seen.add(key)
    available = [
        item for item in result
        if item.get("status") == "PENDING"
        and (not item.get("lease_expires_at") or item["lease_expires_at"] <= now_epoch)
    ]
    if not available:
        return result, None
    selected = sorted(available, key=lambda item: (item.get("priority", 100), item["idempotency_key"]))[0]
    selected.update(
        status="LEASED",
        lease_owner=owner,
        heartbeat_at=now_epoch,
        lease_expires_at=now_epoch + lease_seconds,
    )
    return result, deepcopy(selected)


def heartbeat_work(queue, idempotency_key, owner, now_epoch, lease_seconds=300):
    result = deepcopy(queue)
    match = next((item for item in result if item.get("idempotency_key") == idempotency_key), None)
    if not match or match.get("status") != "LEASED":
        raise WorkspaceError("LEASE_NOT_FOUND")
    if match.get("lease_owner") != owner or match.get("lease_expires_at", 0) <= now_epoch:
        raise WorkspaceError("LEASE_OWNER_OR_EXPIRY_MISMATCH")
    match["heartbeat_at"] = now_epoch
    match["lease_expires_at"] = now_epoch + lease_seconds
    return result


def append_evidence(history, receipt):
    if not isinstance(history, list) or not isinstance(receipt, dict):
        raise WorkspaceError("INVALID_EVIDENCE")
    previous = history[-1]["digest"] if history else "GENESIS"
    if history:
        for index, item in enumerate(history):
            expected_previous = "GENESIS" if index == 0 else history[index - 1]["digest"]
            unsigned = {key: value for key, value in item.items() if key != "digest"}
            if unsigned.get("previous_digest") != expected_previous:
                raise WorkspaceError("EVIDENCE_CHAIN_BROKEN")
            expected = hashlib.sha256(_canonical(unsigned).encode()).hexdigest()
            if item.get("digest") != expected:
                raise WorkspaceError("EVIDENCE_CHAIN_BROKEN")
    if receipt.get("risk") in {"HIGH", "CRITICAL"} and not receipt.get("independent_review_id"):
        raise WorkspaceError("INDEPENDENT_REVIEW_REQUIRED")
    unsigned = deepcopy(receipt)
    unsigned["previous_digest"] = previous
    entry = {**unsigned, "digest": hashlib.sha256(_canonical(unsigned).encode()).hexdigest()}
    return [*deepcopy(history), entry]
