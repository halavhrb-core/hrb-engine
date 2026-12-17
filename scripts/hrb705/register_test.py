"""Offline tests for optional registration. No external executable or token is used."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import register as reg

SHA = "a"*40
ROOT = Path(__file__).resolve().parents[2]
LAUNCH = ROOT/"scripts/hrb-register-runner.sh"


class Registration(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.tmp = Path(temp.name)
        self.bundle = self.tmp/"runner.tar.gz"
        self.pin = self.make_archive(["config.sh", "run.sh"])

    def make_archive(self, files):
        with tarfile.open(self.bundle, "w:gz") as out:
            for name in files:
                out.addfile(tarfile.TarInfo(name))
        return hashlib.sha256(self.bundle.read_bytes()).hexdigest()

    def test_dry(self):
        raw = subprocess.check_output(["bash", LAUNCH, "--dry-run"], stdin=subprocess.DEVNULL)
        self.assertEqual(json.loads(raw)["registered"], 0)

    def test_invalid_arg_rejected(self):
        proc = subprocess.run(["bash", LAUNCH, "--run", self.bundle, self.pin, "trunk"],
                              stdin=subprocess.DEVNULL)
        self.assertEqual(proc.returncode, 64)

    def test_digest_required(self):
        with self.assertRaisesRegex(ValueError, "mismatch"):
            reg.unpack(self.bundle, "b"*64, self.tmp)
        self.assertFalse((self.tmp/"config.sh").exists())

    def test_no_traversal(self):
        pin = self.make_archive(["config.sh", "run.sh", "../outside"])
        with self.assertRaises(tarfile.FilterError):
            reg.unpack(self.bundle, pin, self.tmp/"restricted")
        self.assertFalse((self.tmp/"outside").exists())

    def test_no_reuse(self):
        pin = self.make_archive(["config.sh", "run.sh", ".credentials"])
        with self.assertRaisesRegex(ValueError, "unconfigured"):
            reg.unpack(self.bundle, pin, self.tmp/"restricted")

    def test_no_higher_privilege(self):
        with patch.object(os, "geteuid", return_value=0), self.assertRaises(ValueError):
            reg.run(self.pin, SHA)

    def hook_code(self, branch, **override):
        env = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_JOB="local-ci",
                   GITHUB_REPOSITORY=reg.REPO, GITHUB_SHA=SHA, GITHUB_REF=branch,
                   GITHUB_WORKFLOW_SHA=SHA, GITHUB_WORKFLOW_REF=f"{reg.REPO}/{reg.WORKFLOW}@{branch}")
        return subprocess.run(["bash", "--noprofile", "--norc", "-c", reg.gate(SHA)],
                              env={**env, **override}).returncode

    def test_pinned_manual_both_branches(self):
        for ref in reg.BRANCHES:
            self.assertEqual(self.hook_code(ref), 0)

    def test_reject_different_event_job_sha_workflow_repo_ref(self):
        for key in ("EVENT_NAME", "JOB", "REPOSITORY", "SHA", "WORKFLOW_REF", "WORKFLOW_SHA"):
            self.assertNotEqual(self.hook_code(reg.BRANCHES[0], **{"GITHUB_"+key: "pull_request"}), 0)
        self.assertNotEqual(self.hook_code("refs/heads/unreviewed"), 0)

    def test_manual_contract(self):
        doc = yaml.load((ROOT/reg.WORKFLOW).read_bytes(), Loader=yaml.BaseLoader)
        self.assertEqual(list(doc["on"]), ["workflow_dispatch"])
        self.assertEqual(doc["permissions"], {"contents": "read"})
        self.assertEqual(list(doc["jobs"]), ["local-ci"])
        job = doc["jobs"]["local-ci"]
        self.assertIn("github.sha == inputs.sha", job["if"])
        self.assertIn("hrb705-{0}", job["runs-on"])
        self.assertRegex(job["steps"][0]["uses"], r"^actions/checkout@[0-9a-f]{40}$")
        self.assertEqual(job["steps"][0]["with"]["persist-credentials"], "false")
        self.assertIn("bash scripts/hrb-local-ci-runner.sh --run", job["steps"][1]["run"])

    def simulate(self, ok=True, passed=5):
        token = secrets.token_hex(15)
        (self.tmp/"pnpm").mkdir()
        (self.tmp/"wheels").mkdir()
        (self.tmp/"audit.json").write_text("{}")
        (self.tmp/"audit.sha256").write_text("d"*64)
        calls = []

        def command(cmd, cwd, env, **opts):
            self.assertNotIn(token, str(cmd))
            calls.append(cmd[1])
            if cmd[1] == "config.sh":
                self.assertEqual(env["ACTIONS_RUNNER_INPUT_TOKEN"], token)
                for switch in ["--ephemeral", "--no-default-labels", "--disableupdate"]:
                    self.assertIn(switch, cmd)
                self.assertIn("hrb705-"+SHA, cmd)
                self.assertNotIn("--replace", cmd)
                return subprocess.CompletedProcess(cmd, 0 if ok else 1)
            self.assertNotIn(token, str(env))
            self.assertTrue(Path(env["ACTIONS_RUNNER_HOOK_JOB_STARTED"]).exists())
            receipt = dict(status="PASS", scope="git", passed=passed, sha=SHA, jobs=[{"status":"PASS"}]*5,
                           failed=0, skipped=0, test_skips=0)
            (self.tmp/"receipt.json").write_text(json.dumps(receipt))
            return subprocess.CompletedProcess(cmd, 0)

        output = io.StringIO()
        with patch.object(os, "geteuid", return_value=23456), \
             patch.object(reg, "receipt_dir", return_value=self.tmp), \
             patch.object(reg, "CACHE", self.tmp), patch.object(reg, "BUNDLE", self.bundle), \
             patch.object(sys, "stdin", io.TextIOWrapper(io.BytesIO((token+"\n").encode()))), \
             patch.object(subprocess, "run", side_effect=command), contextlib.redirect_stdout(output):
            try:
                reg.run(self.pin, SHA)
            finally:
                self.assertNotIn(token, output.getvalue())
                self.assertEqual(calls, ["config.sh", "run.sh"] if ok else ["config.sh"])

    def test_single_use_credentials(self):
        self.simulate()

    def test_failed_registration_runs_nothing(self):
        with self.assertRaisesRegex(ValueError, "registration failed"):
            self.simulate(ok=False)

    def test_partial_ci_receipt_fails(self):
        with self.assertRaisesRegex(ValueError, "unsuccessful CI"):
            self.simulate(passed=4)


if __name__ == "__main__":
    unittest.main(verbosity=2)
