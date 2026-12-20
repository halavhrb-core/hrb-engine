"""Fail-closed contract for one HRB orchestration workspace.

This module does not execute business actions. It validates the component
inventory, routes bounded work, provides owner leases, and chains evidence.
"""
from __future__ import annotations

import hashlib
import json
import math
import pathlib
import re
import unicodedata
import urllib.parse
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
GITHUB_BLOB_PATH_PREFIX = (
    "/halavhrb-core/hrb-engine/blob/work/hrb-24-e2e-20261014/"
)
GITHUB_REPOSITORY_PATH_PREFIX = "/halavhrb-core/hrb-engine/"
APPROVED_COMPONENT_HOSTS = {"github.com", "hrb.it.com"}
LEASE_OWNER_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._:-]{0,126}[A-Za-z0-9])?$")


class WorkspaceError(ValueError):
    pass


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _validate_component_link(link):
    if not isinstance(link, str):
        raise WorkspaceError("UNAPPROVED_COMPONENT_LINK")
    try:
        parsed = urllib.parse.urlsplit(link)
        port = parsed.port
    except ValueError as error:
        raise WorkspaceError("UNAPPROVED_COMPONENT_LINK") from error
    if (
        parsed.scheme != "https"
        or parsed.hostname not in APPROVED_COMPONENT_HOSTS
        or parsed.username is not None
        or parsed.password is not None
        or port is not None
        or parsed.query
        or parsed.fragment
    ):
        raise WorkspaceError("UNAPPROVED_COMPONENT_LINK")
    if parsed.hostname == "github.com" and not parsed.path.startswith(
        GITHUB_REPOSITORY_PATH_PREFIX
    ):
        raise WorkspaceError("UNAPPROVED_COMPONENT_LINK")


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
        _validate_component_link(link)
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


def validate_workspace_links(workspace, root):
    """Verify every repository file link against the exact local checkout.

    Tree and pull-request links remain navigation references. Every linked
    GitHub blob must target the controlled PR branch and resolve to a regular
    file inside the supplied root; the receipt pins its bytes without reading
    secrets.
    """
    root = pathlib.Path(root).resolve()
    verified = []
    for component in workspace.get("components", []):
        if component.get("status") != "LINKED":
            continue
        parsed = urllib.parse.urlsplit(component.get("link", ""))
        if parsed.scheme != "https" or parsed.netloc != "github.com":
            continue
        if "/blob/" not in parsed.path:
            continue
        if parsed.query or parsed.fragment or not parsed.path.startswith(GITHUB_BLOB_PATH_PREFIX):
            raise WorkspaceError("COMPONENT_BLOB_REF_DENIED")
        relative_text = urllib.parse.unquote(parsed.path[len(GITHUB_BLOB_PATH_PREFIX):])
        relative = pathlib.PurePosixPath(relative_text)
        if (
            not relative_text
            or relative.is_absolute()
            or any(part in {"", ".", ".."} for part in relative.parts)
        ):
            raise WorkspaceError("COMPONENT_PATH_DENIED")
        candidate = (root / pathlib.Path(*relative.parts)).resolve()
        if root not in candidate.parents:
            raise WorkspaceError("COMPONENT_PATH_DENIED")
        if not candidate.is_file():
            raise WorkspaceError("COMPONENT_LINK_MISSING")
        verified.append({
            "component_id": component["id"],
            "path": relative.as_posix(),
            "sha256": hashlib.sha256(candidate.read_bytes()).hexdigest(),
        })
    return {
        "branch": "work/hrb-24-e2e-20261014",
        "verified_file_count": len(verified),
        "verified_files": verified,
        "valid": True,
    }


def route_work(item):
    action = item.get("action")
    if not isinstance(action, str) or not action:
        raise WorkspaceError("ACTION_REQUIRED")
    canonical_action = re.sub(
        r"[\s-]+", "_", unicodedata.normalize("NFKC", action).strip()
    ).upper()
    if not canonical_action:
        raise WorkspaceError("ACTION_REQUIRED")
    requested_mode = item.get("mode", "DETERMINISTIC")
    if requested_mode not in MODES:
        raise WorkspaceError("INVALID_MODE")
    if requested_mode == "AI_ASSISTED" and canonical_action in AI_DENIED_ACTIONS:
        raise WorkspaceError("AI_ACTION_DENIED")
    if requested_mode == "AI_ASSISTED" and item.get("external_processing_approved") is not True:
        raise WorkspaceError("AI_APPROVAL_REQUIRED")
    return {
        "mode": requested_mode,
        "action": canonical_action,
        "business_execution": False if requested_mode == "AI_ASSISTED" else bool(item.get("business_execution", False)),
        "permission_expansion": False,
    }


def _validate_lease_request(owner, now_epoch, lease_seconds):
    if not isinstance(owner, str) or not LEASE_OWNER_RE.fullmatch(owner):
        raise WorkspaceError("OWNER_REQUIRED")
    if (
        type(now_epoch) not in (int, float)
        or not math.isfinite(now_epoch)
        or now_epoch < 0
        or type(lease_seconds) is not int
        or not 30 <= lease_seconds <= 3600
    ):
        raise WorkspaceError("INVALID_LEASE")


def claim_work(queue, owner, now_epoch, lease_seconds=300):
    _validate_lease_request(owner, now_epoch, lease_seconds)
    result = deepcopy(queue)
    seen = set()
    for item in result:
        key = item.get("idempotency_key")
        if not key or key in seen:
            raise WorkspaceError("DUPLICATE_IDEMPOTENCY_KEY")
        seen.add(key)
    available = []
    for item in result:
        status = item.get("status")
        if status == "PENDING":
            available.append(item)
            continue
        if status != "LEASED":
            continue
        expires_at = item.get("lease_expires_at")
        if (
            type(expires_at) not in (int, float)
            or not math.isfinite(expires_at)
            or expires_at < 0
        ):
            raise WorkspaceError("INVALID_LEASE")
        if expires_at <= now_epoch:
            available.append(item)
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
    _validate_lease_request(owner, now_epoch, lease_seconds)
    if not idempotency_key or not isinstance(idempotency_key, str):
        raise WorkspaceError("IDEMPOTENCY_KEY_REQUIRED")
    result = deepcopy(queue)
    matches = [item for item in result if item.get("idempotency_key") == idempotency_key]
    if len(matches) > 1:
        raise WorkspaceError("DUPLICATE_IDEMPOTENCY_KEY")
    match = matches[0] if matches else None
    if not match or match.get("status") != "LEASED":
        raise WorkspaceError("LEASE_NOT_FOUND")
    expires_at = match.get("lease_expires_at")
    if (
        type(expires_at) not in (int, float)
        or not math.isfinite(expires_at)
        or expires_at < 0
    ):
        raise WorkspaceError("INVALID_LEASE")
    if match.get("lease_owner") != owner or expires_at <= now_epoch:
        raise WorkspaceError("LEASE_OWNER_OR_EXPIRY_MISMATCH")
    last_heartbeat = match.get("heartbeat_at")
    if last_heartbeat is not None:
        if (
            type(last_heartbeat) not in (int, float)
            or not math.isfinite(last_heartbeat)
            or last_heartbeat < 0
            or last_heartbeat >= expires_at
        ):
            raise WorkspaceError("INVALID_LEASE")
        if now_epoch < last_heartbeat:
            raise WorkspaceError("STALE_HEARTBEAT")
    match["heartbeat_at"] = now_epoch
    # A delayed or shorter renewal must never make the current lease expire sooner.
    match["lease_expires_at"] = max(expires_at, now_epoch + lease_seconds)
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


