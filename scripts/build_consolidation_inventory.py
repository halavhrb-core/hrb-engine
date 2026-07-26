#!/usr/bin/env python3
"""Build a safe, deduplicated inventory for HRB repository consolidation.

The tool never copies files and never prints secret values. It records metadata,
content hashes, normalized hashes, domain hints, duplicate groups, and risk rule
names so a human-reviewed migration plan can be produced before any code move.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

EXCLUDED_DIRS = {
    ".git",
    ".hg",
    ".svn",
    ".idea",
    ".vscode",
    ".mypy_cache",
    ".pytest_cache",
    ".ruff_cache",
    ".tox",
    ".venv",
    "venv",
    "__pycache__",
    "node_modules",
    "dist",
    "build",
    "coverage",
    ".next",
    ".nuxt",
    ".turbo",
    "target",
    "vendor",
}

TEXT_EXTENSIONS = {
    ".c",
    ".cc",
    ".conf",
    ".cpp",
    ".css",
    ".csv",
    ".env",
    ".example",
    ".go",
    ".graphql",
    ".h",
    ".hpp",
    ".html",
    ".ini",
    ".java",
    ".js",
    ".json",
    ".jsx",
    ".kt",
    ".kts",
    ".md",
    ".mjs",
    ".php",
    ".properties",
    ".py",
    ".rb",
    ".rs",
    ".scss",
    ".sh",
    ".sql",
    ".svg",
    ".toml",
    ".ts",
    ".tsx",
    ".txt",
    ".vue",
    ".xml",
    ".yaml",
    ".yml",
}

RISKY_FILE_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("runtime_environment_file", re.compile(r"(^|/)\.env($|\.)", re.IGNORECASE)),
    (
        "private_key_filename",
        re.compile(
            r"(^|/)(id_rsa|id_ed25519|.*\.(pem|p12|pfx|key)|credentials\.json|service-account.*\.json)$",
            re.IGNORECASE,
        ),
    ),
    ("database_dump", re.compile(r"\.(dump|bak|backup|sqlite|sqlite3)$", re.IGNORECASE)),
)

SECRET_CONTENT_RULES: tuple[tuple[str, re.Pattern[bytes]], ...] = (
    (
        "private_key_material",
        re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    ),
    ("aws_access_key", re.compile(rb"\bAKIA[0-9A-Z]{16}\b")),
    ("github_token", re.compile(rb"\bgh[pousr]_[A-Za-z0-9_]{30,}\b")),
    ("openai_style_key", re.compile(rb"\bsk-[A-Za-z0-9_-]{20,}\b")),
    (
        "generic_secret_assignment",
        re.compile(
            rb"(?i)\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password)\s*[:=]\s*['\"]?[A-Za-z0-9+/=_-]{16,}"
        ),
    ),
)

DOMAIN_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("tests", ("/test", "/tests/", ".test.", ".spec.", "pytest")),
    ("governance", ("governance", "blueprint", "compliance", "constitution", "audit_log", "change_control")),
    ("identity_security", ("auth", "oauth", "otp", "session", "rbac", "permission", "security", "mfa")),
    ("tenant_control", ("tenant", "organization", "branch", "subscription", "plan", "control_plane")),
    ("customer_portal", ("customer", "client", "portal", "invitation", "access_grant", "service_request")),
    ("documents_evidence", ("document", "attachment", "evidence", "extraction", "review_case")),
    ("accounting_finance", ("account", "invoice", "payment", "expense", "journal", "finance", "zatca")),
    ("logistics", ("logistic", "shipment", "trip", "fleet", "vehicle", "driver", "delivery", "transport")),
    ("warehouse_inventory", ("warehouse", "inventory", "stock", "barcode", "fulfillment")),
    ("maintenance_spare_parts", ("maintenance", "diagnostic", "work_order", "spare", "part")),
    ("grocery_retail", ("grocery", "retail", "pos", "cashier", "cart", "product")),
    ("farm_cold_chain", ("farm", "crop", "harvest", "cold_chain", "temperature")),
    ("monitoring_devices", ("monitoring", "sensor", "camera", "device", "alert", "telemetry")),
    ("integrations", ("integration", "connector", "adapter", "webhook", "api_gateway")),
    ("ui_engine", ("client/", "frontend", "engine/", "component", "page", "vite", "react")),
    ("deployment_infra", ("docker", "deploy", "infra", "nginx", "caddy", "workflow", "terraform", "ansible")),
)

CODE_EXTENSIONS = {
    ".c",
    ".cc",
    ".cpp",
    ".go",
    ".h",
    ".hpp",
    ".java",
    ".js",
    ".jsx",
    ".kt",
    ".kts",
    ".php",
    ".py",
    ".rb",
    ".rs",
    ".sh",
    ".sql",
    ".ts",
    ".tsx",
    ".vue",
}

DOC_EXTENSIONS = {".md", ".txt", ".rst", ".adoc"}
CONFIG_EXTENSIONS = {".json", ".yaml", ".yml", ".toml", ".ini", ".conf", ".properties"}


@dataclass(frozen=True)
class Source:
    name: str
    root: Path
    priority: int


def parse_source(value: str, priority: int) -> Source:
    if "=" not in value:
        raise argparse.ArgumentTypeError("source must use NAME=PATH")
    name, raw_path = value.split("=", 1)
    name = name.strip()
    if not name or not re.fullmatch(r"[A-Za-z0-9_.-]+", name):
        raise argparse.ArgumentTypeError(f"invalid source name: {name!r}")
    root = Path(raw_path).expanduser().resolve()
    if not root.is_dir():
        raise argparse.ArgumentTypeError(f"source path is not a directory: {root}")
    return Source(name=name, root=root, priority=priority)


def iter_files(root: Path) -> Iterator[Path]:
    for current_root, dir_names, file_names in os.walk(root):
        dir_names[:] = sorted(name for name in dir_names if name not in EXCLUDED_DIRS)
        base = Path(current_root)
        for file_name in sorted(file_names):
            path = base / file_name
            if path.is_symlink():
                continue
            if path.is_file():
                yield path


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def read_prefix(path: Path, limit: int) -> bytes:
    with path.open("rb") as handle:
        return handle.read(limit)


def is_probably_text(path: Path, prefix: bytes) -> bool:
    if path.suffix.lower() in TEXT_EXTENSIONS:
        return True
    if b"\x00" in prefix:
        return False
    if not prefix:
        return True
    printable = sum(byte in b"\t\n\r" or 32 <= byte <= 126 or byte >= 128 for byte in prefix)
    return printable / len(prefix) >= 0.90


def normalize_text(path: Path, raw: bytes) -> bytes | None:
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None

    text = unicodedata.normalize("NFKC", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.rstrip() for line in text.split("\n")]
    compact: list[str] = []
    blank = False
    for line in lines:
        if line:
            compact.append(line)
            blank = False
        elif not blank:
            compact.append("")
            blank = True
    normalized = "\n".join(compact).strip() + "\n"

    if path.suffix.lower() == ".json":
        try:
            parsed = json.loads(normalized)
        except json.JSONDecodeError:
            pass
        else:
            normalized = json.dumps(
                parsed,
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            )

    return normalized.encode("utf-8")


def classify_kind(path: Path) -> str:
    suffix = path.suffix.lower()
    lowered = path.as_posix().lower()
    if "/test" in f"/{lowered}" or ".test." in lowered or ".spec." in lowered:
        return "test"
    if suffix in CODE_EXTENSIONS:
        return "code"
    if suffix in DOC_EXTENSIONS:
        return "documentation"
    if suffix in CONFIG_EXTENSIONS or path.name.lower() in {"dockerfile", "makefile"}:
        return "configuration"
    if suffix in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf"}:
        return "asset"
    return "other"


def infer_domain(relative_path: str) -> str:
    lowered = "/" + relative_path.lower().replace("\\", "/")
    scores: Counter[str] = Counter()
    for domain, tokens in DOMAIN_RULES:
        for token in tokens:
            if token in lowered:
                scores[domain] += 1
    if not scores:
        return "unclassified"
    return sorted(scores.items(), key=lambda item: (-item[1], item[0]))[0][0]


def filename_risks(relative_path: str) -> list[str]:
    normalized = relative_path.replace("\\", "/")
    return [name for name, pattern in RISKY_FILE_RULES if pattern.search(normalized)]


def content_secret_counts(raw: bytes) -> dict[str, int]:
    counts: dict[str, int] = {}
    for name, pattern in SECRET_CONTENT_RULES:
        count = len(pattern.findall(raw))
        if count:
            counts[name] = count
    return counts


def initial_decision(kind: str, empty: bool, risk_flags: Sequence[str]) -> str:
    if empty:
        return "REJECT_EMPTY"
    if risk_flags:
        return "QUARANTINE"
    if kind == "documentation":
        return "REFERENCE_REVIEW"
    if kind == "asset":
        return "ASSET_REVIEW"
    return "ADAPT_REVIEW"


def scan_source(source: Source, secret_scan_limit: int) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for path in iter_files(source.root):
        relative = path.relative_to(source.root).as_posix()
        stat = path.stat()
        digest = sha256_file(path)
        prefix = read_prefix(path, secret_scan_limit)
        text_like = is_probably_text(path, prefix)
        normalized_digest: str | None = None
        empty = stat.st_size == 0

        if text_like and stat.st_size <= secret_scan_limit:
            normalized = normalize_text(path, prefix)
            if normalized is not None:
                normalized_digest = hashlib.sha256(normalized).hexdigest()
                empty = not normalized.strip()

        risks = filename_risks(relative)
        secret_counts: dict[str, int] = {}
        if text_like:
            secret_counts = content_secret_counts(prefix)
            risks.extend(name for name in secret_counts if name not in risks)
        risks = sorted(set(risks))
        kind = classify_kind(Path(relative))

        rows.append(
            {
                "repository": source.name,
                "source_priority": source.priority,
                "path": relative,
                "name": path.name,
                "extension": path.suffix.lower(),
                "size_bytes": stat.st_size,
                "kind": kind,
                "domain": infer_domain(relative),
                "sha256": digest,
                "normalized_sha256": normalized_digest,
                "is_text": text_like,
                "is_empty": empty,
                "risk_flags": risks,
                "secret_rule_counts": secret_counts,
                "proposed_decision": initial_decision(kind, empty, risks),
                "duplicate_group": None,
                "normalized_duplicate_group": None,
            }
        )
    return rows


def canonical_sort_key(row: dict[str, Any]) -> tuple[int, int, str]:
    return (int(row["source_priority"]), len(str(row["path"])), str(row["path"]))


def assign_duplicate_decisions(rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    exact_map: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    normalized_map: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        exact_map[row["sha256"]].append(row)
        if row["normalized_sha256"]:
            normalized_map[row["normalized_sha256"]].append(row)

    exact_groups: list[dict[str, Any]] = []
    for index, members in enumerate(
        sorted(
            (group for group in exact_map.values() if len(group) > 1),
            key=lambda group: min((item["repository"], item["path"]) for item in group),
        ),
        start=1,
    ):
        group_id = f"exact-{index:05d}"
        ordered = sorted(members, key=canonical_sort_key)
        canonical = ordered[0]
        for member in ordered:
            member["duplicate_group"] = group_id
            if not member["risk_flags"] and not member["is_empty"]:
                member["proposed_decision"] = (
                    "CANONICAL_CANDIDATE" if member is canonical else "REJECT_EXACT_DUPLICATE"
                )
        exact_groups.append(
            {
                "group_id": group_id,
                "sha256": canonical["sha256"],
                "canonical": {
                    "repository": canonical["repository"],
                    "path": canonical["path"],
                },
                "members": [
                    {"repository": item["repository"], "path": item["path"]}
                    for item in ordered
                ],
            }
        )

    normalized_groups: list[dict[str, Any]] = []
    normalized_candidates = []
    for group in normalized_map.values():
        if len(group) <= 1:
            continue
        exact_hashes = {item["sha256"] for item in group}
        if len(exact_hashes) <= 1:
            continue
        normalized_candidates.append(group)

    for index, members in enumerate(
        sorted(
            normalized_candidates,
            key=lambda group: min((item["repository"], item["path"]) for item in group),
        ),
        start=1,
    ):
        group_id = f"normalized-{index:05d}"
        ordered = sorted(members, key=canonical_sort_key)
        canonical = ordered[0]
        for member in ordered:
            member["normalized_duplicate_group"] = group_id
            if (
                member["duplicate_group"] is None
                and not member["risk_flags"]
                and not member["is_empty"]
            ):
                member["proposed_decision"] = (
                    "CANONICAL_CANDIDATE"
                    if member is canonical
                    else "MERGE_NORMALIZED_DUPLICATE"
                )
        normalized_groups.append(
            {
                "group_id": group_id,
                "normalized_sha256": canonical["normalized_sha256"],
                "canonical": {
                    "repository": canonical["repository"],
                    "path": canonical["path"],
                },
                "members": [
                    {"repository": item["repository"], "path": item["path"]}
                    for item in ordered
                ],
            }
        )

    return exact_groups, normalized_groups


def basename_collisions(rows: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    by_name: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        by_name[str(row["name"]).casefold()].append(row)

    collisions: list[dict[str, Any]] = []
    for name, members in sorted(by_name.items()):
        if len(members) <= 1:
            continue
        hashes = {item["sha256"] for item in members}
        repositories = {item["repository"] for item in members}
        if len(hashes) <= 1 or len(repositories) <= 1:
            continue
        collisions.append(
            {
                "basename": name,
                "members": [
                    {
                        "repository": item["repository"],
                        "path": item["path"],
                        "sha256": item["sha256"],
                    }
                    for item in sorted(members, key=canonical_sort_key)
                ],
            }
        )
    return collisions


def build_inventory(sources: Sequence[Source], secret_scan_limit: int) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    source_summaries: list[dict[str, Any]] = []
    for source in sources:
        scanned = scan_source(source, secret_scan_limit)
        rows.extend(scanned)
        source_summaries.append(
            {
                "name": source.name,
                "root": str(source.root),
                "priority": source.priority,
                "file_count": len(scanned),
                "total_bytes": sum(int(item["size_bytes"]) for item in scanned),
            }
        )

    exact_groups, normalized_groups = assign_duplicate_decisions(rows)
    collisions = basename_collisions(rows)
    decision_counts = Counter(str(row["proposed_decision"]) for row in rows)
    domain_counts = Counter(str(row["domain"]) for row in rows)
    risk_counts: Counter[str] = Counter()
    for row in rows:
        risk_counts.update(str(flag) for flag in row["risk_flags"])

    rows.sort(key=lambda row: (int(row["source_priority"]), str(row["path"])))
    return {
        "schema_version": "1.0.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "safety": {
            "copies_files": False,
            "prints_secret_values": False,
            "secret_scan_is_advisory": True,
        },
        "sources": source_summaries,
        "summary": {
            "file_count": len(rows),
            "exact_duplicate_groups": len(exact_groups),
            "normalized_duplicate_groups": len(normalized_groups),
            "basename_collision_groups": len(collisions),
            "decision_counts": dict(sorted(decision_counts.items())),
            "domain_counts": dict(sorted(domain_counts.items())),
            "risk_rule_counts": dict(sorted(risk_counts.items())),
        },
        "exact_duplicate_groups": exact_groups,
        "normalized_duplicate_groups": normalized_groups,
        "basename_collisions": collisions,
        "files": rows,
    }


def atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=path.parent,
        prefix=f".{path.name}.",
        suffix=".tmp",
        delete=False,
    ) as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2, sort_keys=True)
        handle.write("\n")
        temp_name = handle.name
    os.replace(temp_name, path)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Create a deduplicated, secret-safe inventory for HRB repository consolidation."
    )
    parser.add_argument(
        "--source",
        action="append",
        required=True,
        metavar="NAME=PATH",
        help="Source repository checkout. Repeat in canonical priority order.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="Path for the generated JSON inventory.",
    )
    parser.add_argument(
        "--secret-scan-limit-bytes",
        type=int,
        default=2 * 1024 * 1024,
        help="Maximum bytes read per file for text normalization and advisory secret scanning.",
    )
    parser.add_argument(
        "--fail-on-risk",
        action="store_true",
        help="Return exit code 2 when any risk rule is detected.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.secret_scan_limit_bytes < 1024:
        parser.error("--secret-scan-limit-bytes must be at least 1024")

    sources: list[Source] = []
    names: set[str] = set()
    for priority, raw in enumerate(args.source):
        try:
            source = parse_source(raw, priority)
        except argparse.ArgumentTypeError as exc:
            parser.error(str(exc))
        if source.name in names:
            parser.error(f"duplicate source name: {source.name}")
        names.add(source.name)
        sources.append(source)

    inventory = build_inventory(sources, args.secret_scan_limit_bytes)
    output = args.output.expanduser().resolve()
    atomic_write_json(output, inventory)

    summary = inventory["summary"]
    print(
        "Inventory written to "
        f"{output} ({summary['file_count']} files, "
        f"{summary['exact_duplicate_groups']} exact duplicate groups, "
        f"{summary['normalized_duplicate_groups']} normalized duplicate groups)."
    )
    if args.fail_on_risk and summary["risk_rule_counts"]:
        print("Risk rules were detected; review the inventory before migration.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
