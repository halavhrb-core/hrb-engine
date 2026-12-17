import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
import verify_origin as origin

SHA = "a" * 40


def documents():
    release = {"service": "hrb-engine", "commit": SHA, "canonicalHead": SHA,
               "canonicalAligned": True, "assetDigest": "b" * 64}
    return {"/api/version": release, "/api/health": {"ok": True, "service": "hrb-engine"},
            "/ready": {"ready": True, "release": release.copy(), "dependencies": [
                {"name": "database", "state": "ok"}, {"name": "release_identity", "state": "ok"}]}}


def make_bundle(path, dns):
    path.mkdir(mode=0o700)
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-keyout", path / "privkey.pem", "-out", path / "fullchain.pem",
                    "-days", "3", "-subj", "/CN=local-only", "-addext", "subjectAltName=DNS:" + dns],
                   capture_output=True, check=True)


class TestOrigin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        make_bundle(cls.root / "old", "other.invalid")
        make_bundle(cls.root / "new", origin.HOST)
        cls.ca = cls.root / "new" / "fullchain.pem"
        cls.pin = origin.bundle(cls.root, "new", cls.ca)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        origin.switch(self.root, "old")

    def test_invalid_scope(self):
        with self.assertRaisesRegex(origin.GuardError, "POSTGRES_SCOPE"):
            origin.postgres("host=remote", "test", 5432)
        with self.assertRaisesRegex(origin.GuardError, "BUNDLE_NAME"):
            origin.bundle(self.root, "../escape")

    def test_reject_wrong_name_untrusted_and_mismatched_key(self):
        with self.assertRaisesRegex(origin.GuardError, "TLS_SAN"):
            origin.bundle(self.root, "old", self.ca)
        with self.assertRaisesRegex(origin.GuardError, "TLS_CHAIN"):
            origin.bundle(self.root, "new")
        invalid = self.root / "bad"
        invalid.mkdir()
        shutil.copy(self.ca, invalid / "fullchain.pem")
        shutil.copy(self.root / "old" / "privkey.pem", invalid / "privkey.pem")
        with self.assertRaisesRegex(origin.GuardError, "TLS_KEY_MISMATCH"):
            origin.bundle(self.root, "bad", self.ca)

    def test_release_mismatch_and_dependency_rejection(self):
        self.assertEqual(origin.release(SHA, documents().__getitem__), "b" * 64)
        for field, wrong in (("commit", "0"*40), ("assetDigest", "1"*64), ("canonicalAligned", False)):
            d = documents()
            d["/ready"]["release"][field] = wrong
            with self.assertRaises(origin.GuardError):
                origin.release(SHA, d.__getitem__)
        d = documents()
        d["/ready"]["dependencies"][0]["state"] = "degraded"
        with self.assertRaisesRegex(origin.GuardError, "DEPENDENCIES"):
            origin.release(SHA, d.__getitem__)

    def test_n8n_requires_both_health_endpoints(self):
        results = {"/healthz": "ok", "/healthz/readiness": "error"}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"status": results[self.path]}).encode())

        with HTTPServer((origin.LOOPBACK, 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                with self.assertRaisesRegex(origin.GuardError, "N8N_READINESS"):
                    origin.n8n(server.server_port)
                results["/healthz/readiness"] = "ok"
                origin.n8n(server.server_port)
            finally:
                server.shutdown()
                thread.join()

    def test_pin_refusal_changes_nothing(self):
        with self.assertRaisesRegex(origin.GuardError, "CERTIFICATE_PIN"):
            origin.rotate(self.root, "new", "0"*64, self.fail, self.fail, self.ca)
        self.assertEqual(os.readlink(self.root / "current"), "old")

    def test_atomic_switch_and_rollback_on_failed_health(self):
        events = []
        reload = lambda: events.append(os.readlink(self.root / "current"))
        with self.assertRaisesRegex(origin.GuardError, "PREVIOUS_BUNDLE_RESTORED_AND_RELOADED"):
            origin.rotate(self.root, "new", self.pin, lambda _: self.fail("health"), reload, self.ca)
        self.assertEqual(events, ["new", "old"])
        self.assertEqual(os.readlink(self.root / "current"), "old")
        origin.rotate(self.root, "new", self.pin, lambda p: self.assertEqual(self.pin, p), reload, self.ca)
        self.assertEqual(events, ["new", "old", "new"])

    def test_reload_failure_report(self):
        with self.assertRaisesRegex(origin.GuardError, "ROLLBACK_FAILED"):
            origin.rotate(self.root, "new", self.pin, self.fail, self.fail, self.ca)
        self.assertEqual(os.readlink(self.root / "current"), "old")

    def test_local_tls_sni_and_exact_release(self):
        seen = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(documents()[self.path]).encode())

        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(self.ca, self.root / "new" / "privkey.pem")
        tls.set_servername_callback(lambda s, name, ctx: seen.append(name))
        client = ssl.create_default_context(cafile=str(self.ca))
        with HTTPServer((origin.LOOPBACK, 0), Handler) as server:
            server.socket = tls.wrap_socket(server.socket, server_side=True)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                def request(path):
                    return origin.read(server.server_port, path, client, self.pin)
                self.assertEqual(origin.release(SHA, request), "b"*64)
                self.assertEqual(seen, [origin.HOST] * 3)
            finally:
                server.shutdown()
                thread.join()

    @unittest.skipUnless(os.getenv("HRB_ORIGIN_LOCAL_DB_TEST") == "1", "disposable PostgreSQL required")
    def test_postgres_read(self):
        origin.postgres("hrb_guard_test", os.environ["PGUSER"], int(os.environ["PGPORT"]), shutil.which("psql"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
