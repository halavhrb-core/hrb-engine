"""Verify immutable production evidence; only the go-live apply phase writes to n8n."""
import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CONFIG = Path("/etc/hrb")
STEPS = ("test_pass", "review_checked", "preview_pass", "technical_receipt")
TASKS = ("CI-76", "FIELD-01", "FIN-01", "HOME-01", "HUB-01", "LEDGER-01",
         "OFFICE-14", "QA-01", "E2E-23", "FARMS-01", "OFFICE-01")
MIN_TESTS = {"CI-76": 5, "LEDGER-01": 30, "OFFICE-14": 25, "QA-01": 15, "OFFICE-01": 27}
HEX = re.compile("[a-f0-9]{64}")
NAME = re.compile("[A-Za-z0-9_.@:-]{1,128}")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs), "DUPLICATE_FIELD")
    return data


def parse(raw):
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique)


def identities():
    def data(path):
        return parse((ROOT / path).read_bytes())

    local = data("docs/operations/evidence/autonomy/local-acceptance.json")
    tasks = local["pending"] + [row["ticket"] for row in local["chains"]]
    require(sorted(tasks) == sorted(TASKS), "TASK_CATALOG_DRIFT")
    agents = [a["id"] for a in data("config/source-bound-agents.json")["agents"]
              if a["enabled"] and a["private_owner_only"]]
    specialists = data("config/orchestration-workspace.json")["specialists"]
    require(len(agents) == 29 and sorted(agents) == sorted(data("autonomy/sectors/knowledge.json"))
            == sorted(["coordinator"] + [a["agent_id"] for a in specialists]), "AGENT_CATALOG_DRIFT")
    ts = (ROOT / "server/services/developmentServices.ts").read_text(encoding="utf-8")
    services, _ = json.JSONDecoder(object_pairs_hook=unique).raw_decode(
        ts.split("export const DEVELOPMENT_SERVICES =", 1)[1].lstrip())
    caps = [s["id"] for s in services]
    require(sorted(caps) == [f"capability-{i:02d}" for i in range(1, 33)] +
            ["preventive-maintenance"], "CAPABILITY_CATALOG_DRIFT")
    return {"task": TASKS, "agent": agents, "capability": caps}


def trusted(path, limit=65536, private=False):
    # The trust anchor is outside the repository and controlled by the host owner.
    for p in [path, *path.parents]:
        st = p.lstat()
        expected = stat.S_ISREG if p == path else stat.S_ISDIR
        require(expected(st.st_mode) and st.st_uid == 0 and not st.st_mode & 0o022,
                "UNSAFE_CONFIG_PATH")
    require(not private or not path.stat().st_mode & 0o077, "EXPOSED_DB_CREDENTIALS")
    require(0 < path.stat().st_size <= limit, "BAD_FILE_SIZE")
    payload = path.read_bytes()
    require(0 < len(payload) <= limit, "BAD_FILE_SIZE")
    return payload


def verify_signature(key, sig, raw):
    # Verify the exact bytes we parsed. No re-open of deployer-supplied files.
    with tempfile.TemporaryDirectory() as work:
        keyfile = Path(work, "reviewer.pem")
        keyfile.write_bytes(key)
        sigfile = Path(work, "registry.sig")
        sigfile.write_bytes(sig)
        msg = Path(work, "registry.json")
        msg.write_bytes(raw)
        opts = {"capture_output": True, "timeout": 10}
        der = subprocess.run(["openssl", "pkey", "-pubin", "-in", keyfile, "-outform", "DER"], **opts)
        require(der.returncode == 0 and len(sig) == 64 and len(der.stdout) == 44 and
                der.stdout.startswith(bytes.fromhex("302a300506032b6570032100")), "ED25519_KEY")
        checked = subprocess.run(["openssl", "pkeyutl", "-verify", "-pubin", "-inkey", keyfile,
                                  "-rawin", "-in", msg, "-sigfile", sigfile], **opts)
        require(checked.returncode == 0, "INVALID_REVIEW_SIGNATURE")
        return sha(der.stdout)


def counts(proof, minimum):
    require(type(proof["tests"]) is int and proof["tests"] >= minimum and
            all(type(proof[k]) is int and proof[k] == 0
                for k in ("failed", "skipped", "paid_calls", "cloud_calls")), "FAILED_EVIDENCE")


def verify(reg, inventory, env):
    raw = trusted(reg / "registry.json", 131072)
    sig = trusted(reg / "registry.sig", 64)
    signer = verify_signature(trusted(reg / "reviewer.pem", 512), sig, raw)
    doc = parse(raw)
    expected = {(kind, i) for kind, ids in inventory.items() for i in ids}
    require(set(doc) == {"format", "sha", "build", "reviewer", "issued_at", "expires_at", "entries"}
            and doc["format"] == "hrb.hrb705.acceptance.v1", "WRONG_FORMAT")
    release, build, ci = (env[k] for k in ("HRB_RELEASE_SHA", "HRB_BUILD_SHA256", "HRB_CI_RECEIPT_SHA256"))
    require(re.fullmatch("[a-f0-9]{40}", release) and HEX.fullmatch(build) and HEX.fullmatch(ci)
            and doc["sha"] == release and doc["build"] == build, "RELEASE_MISMATCH")
    require(type(doc["issued_at"]) is int and type(doc["expires_at"]) is int
            and 0 < doc["issued_at"] <= time.time() < doc["expires_at"], "EXPIRED_OR_FUTURE")
    reviewer = doc["reviewer"]
    require(NAME.fullmatch(reviewer) and len(doc["entries"]) == len(expected), "PARTIAL_REGISTRY")
    executions = set()
    proofs = {}
    for row in doc["entries"]:
        ident = (row["kind"], row["id"])
        require(set(row) == {"kind", "id", "executor", "proofs"} and ident in expected,
                "UNKNOWN_OR_DUPLICATE_ID")
        expected.remove(ident)
        kind, item = ident
        executor = row["executor"]
        require(NAME.fullmatch(executor) and executor.casefold() != reviewer.casefold(), "SELF_REVIEW")
        events = STEPS if kind == "task" else ("execution_pass",)
        previous, instant = None, 0
        for event, digest in zip(events, row["proofs"], strict=True):
            require(HEX.fullmatch(digest) and digest not in proofs, "INVALID_DIGEST")
            body = trusted(reg / "proofs" / (digest + ".json"), 8192)
            require(sha(body) == digest, "PROOF_DIGEST")
            proof = parse(body)
            proofs[digest] = body.hex()
            actor = reviewer if event in ("review_checked", "technical_receipt") else executor
            fields = dict(sha=release, build=build, kind=kind, id=item, event=event, actor=actor,
                          environment="HRB705", status="PASS", previous=previous)
            allowed = set(fields) | {"at", "artifact_sha256", "synthetic"}
            if event in ("test_pass", "execution_pass"):
                allowed.update(("tests", "failed", "skipped", "paid_calls", "cloud_calls"))
            if event == "execution_pass":
                allowed.update(("execution_id", "source_sha256", "isolated"))
            require(set(proof) == allowed, "UNEXPECTED_PROOF_FIELDS")
            require(all(proof[k] == v for k, v in fields.items()) and proof["synthetic"] is False,
                    "PROOF_IDENTITY")
            require(type(proof["at"]) is int and instant < proof["at"] <= doc["issued_at"],
                    "PROOF_ORDER")
            require(HEX.fullmatch(proof["artifact_sha256"]), "MISSING_ARTIFACT")
            if event in ("test_pass", "execution_pass"):
                counts(proof, MIN_TESTS.get(item, 1))
                if item == "CI-76":
                    require(proof["artifact_sha256"] == ci and proof["tests"] == 5, "CI_RECEIPT_DRIFT")
                if event == "execution_pass":
                    require(isinstance(proof["execution_id"], str), "EXECUTION_ID")
                    execution = uuid.UUID(proof["execution_id"])
                    require(execution.int and execution not in executions and proof["isolated"] is True
                            and HEX.fullmatch(proof["source_sha256"]), "UNVERIFIED_EXECUTION")
                    executions.add(execution)
            previous, instant = digest, proof["at"]
    require(not expected and len(proofs) == 106, "INCOMPLETE_BUNDLE")
    return {"raw": raw.hex(), "signature": sig.hex(), "signer": signer, "proofs": proofs,
            "manifest": sha(raw), "sha": release, "build": build}


def db_settings():
    items = []
    for line in trusted(CONFIG / "registry.env", 4096, private=True).decode().splitlines():
        if line and not line.startswith("#"):
            k, v = line.split("=", 1)
            items.append((k, v))
    cfg = unique(items)
    require(cfg.keys() == {"PGUSER", "PGDATABASE", "PGHOST", "PGPORT", "PGPASSWORD"}
            and cfg["PGHOST"] == "127.0.0.1" and cfg["PGDATABASE"] == "hrb_n8n"
            and cfg["PGUSER"] == "hrb_registry" and cfg["PGPORT"] == "5432" and len(cfg["PGPASSWORD"]) >= 20,
            "DB_IDENTITY")
    return cfg


def query(sql):
    db = db_settings()
    db.update(PATH=os.environ["PATH"], PGCONNECT_TIMEOUT="5", PGOPTIONS="-c search_path=pg_catalog")
    result = subprocess.run(["psql", "-X", "-qAtw", "-v", "ON_ERROR_STOP=1"], env=db,
                            text=True, input=sql, capture_output=True, timeout=50)
    require(result.returncode == 0, "TRANSACTION_FAILED")
    return result.stdout.strip()


def preflight():
    result = query("""
        BEGIN READ ONLY;
        SELECT current_database() = 'hrb_n8n' AND session_user = 'hrb_registry'
           AND inet_server_addr() IS NOT NULL AND NOT pg_is_in_recovery()
           AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
           AND has_database_privilege(current_database(), 'CREATE')
           AND NOT pg_has_role('hrb_n8n', session_user, 'MEMBER')
           AND NOT pg_has_role(session_user, 'hrb_n8n', 'MEMBER')
           AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'hrb_release'
              AND (nspowner <> current_user::regrole OR has_schema_privilege('hrb_n8n', oid,'CREATE')))
        FROM pg_roles WHERE rolname = session_user;
        COMMIT;
    """)
    require(result == "t", "REGISTRY_ROLE")


def apply(packet, env):
    # Called only after the live origin and public health/version/readiness gates.
    require(env.get("HRB_LIVE_MATCH_SHA") == packet["sha"]
            and env.get("HRB_LIVE_BUILD_SHA256") == packet["build"], "NO_LIVE_MATCH")
    template = (HERE / "registry.sql").read_text(encoding="utf-8")
    sql = template.replace("@PACKET_HEX@", json.dumps(packet).encode().hex())
    result = query(sql)
    require(result in ("0", "73"), "UNVERIFIED_TRANSACTION")
    return int(result)


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    for name in ("dry-run", "check", "apply"):
        mode.add_argument("--" + name, action="store_true")
    args = parser.parse_args()
    inventory = identities()
    response = {"expected": {k: len(v) for k, v in inventory.items()}, "inserted": 0}
    if args.dry_run:
        response["mode"] = "dry-run"
    else:
        packet = verify(CONFIG / "acceptance", inventory, os.environ)
        preflight()
        response.update(mode="check", digest=packet["manifest"], verified=len(packet["proofs"]))
        if args.apply:
            response.update(mode="apply", inserted=apply(packet, os.environ), registered=73)
    print(json.dumps(response, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except (KeyError, IndexError, TypeError, OSError, ValueError, subprocess.SubprocessError) as exc:
        code = str(exc) if isinstance(exc, ValueError) and re.fullmatch(r"[A-Z_0-9]+", str(exc)) else "INVALID_INPUT"
        sys.exit("registry: " + code)
