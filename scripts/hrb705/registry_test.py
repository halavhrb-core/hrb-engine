"""Throwaway loopback Postgres and signing keys only. No access to /etc/hrb."""
import copy
import json
import os
import secrets
import socket
import subprocess
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import registry as reg


def command(*cmd, **kwargs):
    return subprocess.run(cmd, check=True, capture_output=True, **kwargs).stdout


def fixtures(directory, inventory, env):
    now = int(time.time())
    doc = dict(format="hrb.hrb705.acceptance.v1", sha=env["HRB_RELEASE_SHA"],
               build=env["HRB_BUILD_SHA256"], reviewer="fixture-review", issued_at=now,
               expires_at=now + 3600, entries=[])
    for kind, ids in inventory.items():
        for item in ids:
            row = dict(kind=kind, id=item, executor="fixture-maker", proofs=[])
            doc["entries"].append(row)
            steps = reg.STEPS if kind == "task" else ["execution_pass"]
            for n, event in enumerate(steps):
                checked = event in ("review_checked", "technical_receipt")
                proof = dict(sha=doc["sha"], build=doc["build"], kind=kind, id=item, event=event,
                             actor=doc["reviewer"] if checked else row["executor"], environment="HRB705",
                             status="PASS", previous=row["proofs"][-1] if n else None, at=now - 4 + n,
                             synthetic=False, artifact_sha256=env["HRB_CI_RECEIPT_SHA256"]
                             if item == "CI-76" and not n else secrets.token_hex(32))
                if not n:
                    proof.update(tests=reg.MIN_TESTS.get(item, 1), failed=0, skipped=0, paid_calls=0, cloud_calls=0)
                if event == "execution_pass":
                    proof.update(execution_id=str(uuid.uuid4()), source_sha256=secrets.token_hex(32), isolated=True)
                row["proofs"].append(store(directory, proof))
    return doc


def store(directory, proof):
    raw = json.dumps(proof).encode()
    h = reg.sha(raw)
    (directory / "proofs" / (h + ".json")).write_bytes(raw)
    return h


class RegistryTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.dir = Path(root.name)
        (self.dir / "proofs").mkdir()
        self.key = self.dir / "fixture-key"
        command("openssl", "genpkey", "-algorithm", "ed25519", "-out", self.key)
        command("openssl", "pkey", "-in", self.key, "-pubout", "-out", self.dir / "reviewer.pem")
        self.ids = reg.identities()
        self.env = {"HRB_RELEASE_SHA": secrets.token_hex(20), "HRB_BUILD_SHA256": secrets.token_hex(32),
                    "HRB_CI_RECEIPT_SHA256": secrets.token_hex(32)}
        self.env.update(HRB_LIVE_MATCH_SHA=self.env["HRB_RELEASE_SHA"], HRB_LIVE_BUILD_SHA256=self.env["HRB_BUILD_SHA256"])
        self.doc = fixtures(self.dir, self.ids, self.env)

    def verify(self, doc, tamper=False):
        raw = self.dir / "registry.json"
        raw.write_bytes(json.dumps(doc).encode())
        command("openssl", "pkeyutl", "-sign", "-rawin", "-inkey", self.key, "-in", raw,
                "-out", self.dir / "registry.sig")
        if tamper:
            raw.write_bytes(raw.read_bytes() + b" ")
        with patch.object(reg, "trusted", lambda p, *_: p.read_bytes()):
            return reg.verify(self.dir, self.ids, self.env)

    def test_exact_catalog(self):
        self.assertEqual([len(v) for v in self.ids.values()], [11, 29, 33])
        self.assertEqual(len(self.verify(self.doc)["proofs"]), 106)

    def test_signature(self):
        with self.assertRaisesRegex(ValueError, "REVIEW_SIGNATURE"):
            self.verify(self.doc, True)

    def test_catalog_rejections(self):
        for bad in [self.doc["entries"][:-1], self.doc["entries"][:-1] + self.doc["entries"][:1]]:
            with self.assertRaises(ValueError):
                self.verify(dict(self.doc, entries=bad))

    def test_expired_and_sha(self):
        for key, value in [("expires_at", 0), ("sha", "a" * 40), ("build", "a" * 64)]:
            with self.assertRaises(ValueError):
                self.verify(dict(self.doc, **{key: value}))

    def test_self_approval(self):
        with self.assertRaisesRegex(ValueError, "SELF_REVIEW"):
            self.verify(dict(self.doc, reviewer="fixture-maker"))

    def test_invalid_proof(self):
        for key, value in [("previous", "a" * 64), ("skipped", 1), ("failed", 1), ("tests", 0),
                           ("synthetic", True), ("paid_calls", 1), ("cloud_calls", 1), ("actor", "anonymous"),
                           ("artifact_sha256", "a" * 64), ("at", self.doc["issued_at"] + 1)]:
            doc = copy.deepcopy(self.doc)
            chain = doc["entries"][0]["proofs"]
            proof = json.loads((self.dir / "proofs" / (chain[0] + ".json")).read_bytes())
            chain[0] = store(self.dir, dict(proof, **{key: value}))
            with self.assertRaises(ValueError):
                self.verify(doc)

    def test_execution_scope(self):
        for key, value in [("isolated", False), ("source_sha256", ""), ("execution_id", "bad"),
                           ("environment", "lab"), ("cloud_calls", 1)]:
            doc = copy.deepcopy(self.doc)
            chain = doc["entries"][-1]["proofs"]
            proof = json.loads((self.dir / "proofs" / (chain[0] + ".json")).read_bytes())
            chain[0] = store(self.dir, dict(proof, **{key: value}))
            with self.assertRaises(ValueError):
                self.verify(doc)

    def test_repeated_execution(self):
        doc = copy.deepcopy(self.doc)
        chains = [r["proofs"] for r in doc["entries"][-2:]]
        a, b = [json.loads((self.dir / "proofs" / (chain[0] + ".json")).read_bytes())
                for chain in chains]
        chains[1][0] = store(self.dir, dict(b, execution_id=a["execution_id"]))
        with self.assertRaisesRegex(ValueError, "UNVERIFIED_EXECUTION"):
            self.verify(doc)

    def test_unbound_artifact(self):
        chain = self.doc["entries"][0]["proofs"]
        path = self.dir / "proofs" / (chain[0] + ".json")
        path.write_bytes(path.read_bytes() + b" ")
        with self.assertRaisesRegex(ValueError, "PROOF_DIGEST"):
            self.verify(self.doc)

    def test_live_match_required(self):
        packet = self.verify(self.doc)
        for key in ("HRB_LIVE_MATCH_SHA", "HRB_LIVE_BUILD_SHA256"):
            with self.assertRaisesRegex(ValueError, "NO_LIVE_MATCH"):
                reg.apply(packet, dict(self.env, **{key: ""}))

    def test_remote_db_denied(self):
        env = b"PGHOST=192.0.2.2\nPGDATABASE=hrb_n8n\nPGPORT=5432\nPGUSER=hrb_registry\nPGPASSWORD=x"
        with patch.object(reg, "trusted", return_value=env):
            with self.assertRaisesRegex(ValueError, "DB_IDENTITY"):
                reg.db_settings()

    def test_postgres_transactions(self):
        # No user-controlled database, socket, fixture signer or account is ever reused.
        data = self.dir / "pgdata"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = str(sock.getsockname()[1])
        password = secrets.token_hex(32)
        pw = self.dir / "init.pass"
        pw.write_text(password + "\n")
        fresh = dict(PATH=os.environ["PATH"], PGHOST="127.0.0.1", PGPORT=port, PGUSER="sandbox",
                     PGPASSWORD=password,
                     PGDATABASE="postgres", LC_ALL="C")
        command("initdb", "-D", data, "-U", "sandbox", "--auth=scram-sha-256", "--pwfile", pw,
                "--no-locale", "-E", "UTF8", env=fresh)
        command("pg_ctl", "-D", data, "-l", self.dir / "pg.log", "-o",
                f"-c unix_socket_directories='' -h 127.0.0.1 -p {port}", "-w", "start", env=fresh)
        self.addCleanup(command, "pg_ctl", "-D", data, "-m", "immediate", "-w", "stop", env=fresh)

        def query(sql, database="hrb_n8n"):
            return command("psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-d", database,
                           input=sql, text=True, env=fresh).strip()

        secret = secrets.token_hex(24)
        query(f"CREATE ROLE hrb_n8n LOGIN; CREATE ROLE hrb_registry LOGIN PASSWORD '{secret}';"
              " CREATE DATABASE hrb_n8n OWNER hrb_n8n; GRANT CREATE ON DATABASE hrb_n8n TO hrb_registry;",
              "postgres")
        db = dict(PGHOST="127.0.0.1", PGPORT=port, PGDATABASE="hrb_n8n", PGUSER="hrb_registry", PGPASSWORD=secret)
        packet = self.verify(self.doc)
        with patch.object(reg, "db_settings", side_effect=lambda: db.copy()):
            reg.preflight()
            self.assertEqual(reg.apply(packet, self.env), 73)
            reg.preflight()
            self.assertEqual(reg.apply(packet, self.env), 0)
            self.assertEqual(query("SET ROLE hrb_n8n; SELECT kind,count(*) FROM hrb_release.decisions"
                                   " GROUP BY kind ORDER BY kind;"), "agent|29\ncapability|33\ntask|11")
            self.assertEqual(query("SELECT has_table_privilege('hrb_n8n','hrb_release.entries','INSERT') OR"
                                   " has_table_privilege('hrb_n8n','hrb_release.manifests','SELECT');"), "f")
            with self.assertRaisesRegex(ValueError, "TRANSACTION_FAILED"):
                reg.apply(self.verify(dict(self.doc, expires_at=self.doc["expires_at"] + 1)), self.env)
            self.env["HRB_RELEASE_SHA"] = self.env["HRB_LIVE_MATCH_SHA"] = secrets.token_hex(20)
            packet = self.verify(fixtures(self.dir, self.ids, self.env))
            query("ALTER TABLE hrb_release.entries ADD CONSTRAINT block_test CHECK "
                  f"(sha <> '{packet['sha']}' OR kind <> 'agent');")
            with self.assertRaisesRegex(ValueError, "TRANSACTION_FAILED"):
                reg.apply(packet, self.env)
            self.assertEqual(query("SELECT count(*) FROM hrb_release.manifests;"), "1")
            self.assertEqual(query("SELECT count(*) FROM hrb_release.entries;"), "73")
        print(json.dumps(dict(scope="temporary_signed_fixtures_only", tasks=11, agents=29, capabilities=33,
                              inserted=73, replay=0, changed_release_rejected=1, rollback=1,
                              production_writes=0)))


if __name__ == "__main__":
    unittest.main(verbosity=2)
