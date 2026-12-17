"""Exercise the archived host inspector without connecting to a host."""
import contextlib
import http.client
import io
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch


class HostTest(unittest.TestCase):
    def inspect(self, status, payload, docker):
        code = (Path(__file__).resolve().parents[1] / "inspect-host.sh").read_text()
        body = code.split("<<'HRB_CHECK'\n", 1)[1].rsplit("\nHRB_CHECK", 1)[0]
        output = io.StringIO()
        with patch.object(http.client, "HTTPConnection") as conn, \
                patch.object(subprocess, "check_output", return_value=docker), \
                contextlib.redirect_stdout(output):
            response = conn.return_value.getresponse.return_value
            response.status = status
            response.read.return_value = payload
            exec(compile(body, "inspect-host.sh", "exec"), {})
            self.assertEqual(conn.call_count, 9)
            self.assertTrue(all(c.args[0] == "127.0.0.1" for c in conn.call_args_list))
            requests = conn.return_value.request.call_args_list
            self.assertEqual(len(requests), 9)
            self.assertTrue(all(c.args[0] == "GET" for c in requests))
        checks = json.loads(output.getvalue())["checks"]
        self.assertEqual(len(checks), 14)
        self.assertNotIn("untrusted-body", output.getvalue())
        return [item["name"] for item in checks if item["state"] == "ok"]

    def test_bad_body(self):
        self.assertEqual(self.inspect(200, b"untrusted-body", ""), [])

    def test_error_status(self):
        self.assertEqual(self.inspect(503, b'{"status":"ok"}', ""), [])

    def test_service_contracts(self):
        accepted = self.inspect(200, b'{"status":"ok","field":"untrusted-body"}',
                                "hrb-postgres\nhrb-tools-redis-extra\n")
        self.assertEqual(sum(name.startswith("n8n ") for name in accepted), 4)
        self.assertIn("Docker hrb-postgres", accepted)
        self.assertNotIn("Docker hrb-tools-redis", accepted)
        self.assertNotIn("HRB engine", accepted)


if __name__ == "__main__":
    unittest.main()
