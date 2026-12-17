"""One GitHub runner for one explicitly selected HRB CI revision."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tarfile
import tempfile

REPO = "halavhrb-core/hrb-engine"
WORKFLOW = ".github/workflows/hrb705-manual.yml"
BRANCHES = ("refs/heads/hrb-phase3-orchestration", "refs/heads/work/hrb-24-e2e-20261014")
BUNDLE = Path("/run/hrb705-runner.tar.gz")
CACHE = Path("/var/cache/hrb705-ci")
TOOLS = "/usr/local/bin:/usr/lib/postgresql/16/bin:/usr/bin:/bin"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def gate(sha):
    require(re.fullmatch("[0-9a-f]{40}", sha), "bad revision")
    return f"""#!/bin/bash
set -euo pipefail
[[ $GITHUB_EVENT_NAME = workflow_dispatch && $GITHUB_JOB = local-ci ]]
[[ $GITHUB_REPOSITORY = '{REPO}' && $GITHUB_SHA = '{sha}' ]]
[[ $GITHUB_REF = '{BRANCHES[0]}' || $GITHUB_REF = '{BRANCHES[1]}' ]]
[[ $GITHUB_WORKFLOW_SHA = '{sha}' ]]
[[ $GITHUB_WORKFLOW_REF = '{REPO}/{WORKFLOW}@'"$GITHUB_REF" ]]
"""


def unpack(path, pin, dest):
    with path.open("rb") as src:
        require(hashlib.file_digest(src, "sha256").hexdigest() == pin, "archive SHA-256 mismatch")
        src.seek(0)
        with tarfile.open(fileobj=src, mode="r:gz") as archive:
            archive.extractall(dest, filter="data")
    require(all((dest/name).is_file() and not (dest/name).is_symlink()
                for name in ("config.sh", "run.sh")), "unsupported runner archive")
    require(not any((dest/n).exists() for n in [".runner", ".credentials", ".env"]),
            "runner archive must be unconfigured")


def receipt_dir():
    logs = Path(os.environ["LOGS_DIRECTORY"])
    require(logs.is_dir() and logs.parent == Path("/var/log") and logs.name.startswith("hrb705-ci-"),
            "missing private systemd logs directory")
    return logs


def run(pin, sha):
    require(os.geteuid() != 0, "runner must be unprivileged")
    hook = gate(sha)
    logs = receipt_dir()
    require((CACHE/"pnpm").is_dir() and (CACHE/"wheels").is_dir() and
            (CACHE/"audit.json").is_file(), "offline cache missing")
    audit_pin = (CACHE/"audit.sha256").read_text().strip()
    require(re.fullmatch("[a-f0-9]{64}", audit_pin), "missing audit pin")
    with tempfile.TemporaryDirectory(dir="/tmp", prefix="hrb705-ci-") as tmp:
        root = Path(tmp)
        runner = root/"runner"
        runner.mkdir()
        unpack(BUNDLE, pin, runner)
        start = root/"check-job.sh"
        start.write_text(hook)
        start.chmod(0o500)
        env = dict(PATH=TOOLS, LANG="C.UTF-8", HOME=tmp, TMPDIR=tmp,
                   HRB_CI_PNPM_STORE=str(CACHE/"pnpm"), HRB_CI_WHEELS=str(CACHE/"wheels"),
                   HRB_CI_AUDIT_FILE=str(CACHE/"audit.json"), HRB_CI_AUDIT_SHA256=audit_pin,
                   HRB_RECEIPT_DIR=str(logs), ACTIONS_RUNNER_HOOK_JOB_STARTED=str(start))
        label = "hrb705-" + sha
        cmd = ["bash", "config.sh", "--unattended", "--url", "https://github.com/" + REPO,
               "--ephemeral", "--disableupdate", "--no-default-labels", "--labels", label,
               "--name", "hrb705-" + secrets.token_hex(8), "--work", "_work"]
        token = sys.stdin.buffer.readline(512).rstrip(b"\r\n")
        require(re.fullmatch(rb"[A-Za-z0-9._~-]{16,300}", token), "bad registration token")
        # Runner's native input env is consumed by configuration, never argv or the job.
        result = subprocess.run(cmd, env=dict(env, ACTIONS_RUNNER_INPUT_TOKEN=token.decode("ascii")),
                                cwd=runner, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, timeout=180)
        del token
        require(result.returncode == 0, "registration failed")
        print(json.dumps({"registered": 1, "label": label, "ephemeral": 1}), flush=True)
        subprocess.run(["bash", "run.sh"], cwd=runner, env=env, stdin=subprocess.DEVNULL, check=True)
        receipt = json.loads((logs/"receipt.json").read_text())
        require(receipt.get("sha") == sha and receipt.get("scope") == "git"
                and receipt.get("status") == "PASS" and receipt.get("passed") == 5
                and len(receipt.get("jobs", [])) == 5
                and all(row["status"] == "PASS" for row in receipt["jobs"])
                and receipt.get("failed") == receipt.get("skipped") == receipt.get("test_skips") == 0,
                "missing or unsuccessful CI receipt")


def main(args):
    if args == ["--dry-run"]:
        subprocess.run(["bash", "-n"], input=gate("a"*40), text=True, check=True)
        print(json.dumps({"mode": "dry-run", "remote_calls": 0, "registered": 0, "jobs": 5,
                          "allowed_revisions_per_session": 1, "persistent_services": 0}))
        return
    require(len(args) == 2 and re.fullmatch("[0-9a-f]{64}", args[0]), "invalid arguments")
    run(*args)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (ValueError, KeyError, OSError, subprocess.SubprocessError, tarfile.TarError) as exc:
        sys.exit(f"HRB registration stopped: {exc}")
