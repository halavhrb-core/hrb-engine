import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class SecretScannerTests(unittest.TestCase):
    def scan(self, text: str):
        with tempfile.TemporaryDirectory(prefix="hrb-secret-scan-test-") as directory:
            root = Path(directory)
            required = [
                "package.json", "config/domains.yaml", "config/integration-connectors.yaml",
                "config/source-bound-agents.json", "config/source-governance.json",
                "database/migrations/001_core_mvp_schema.sql", "drizzle/0025_owner_real_data_admission.sql",
                "docs/operations/HRB_OPERATING_SOURCE.md",
            ]
            for name in required:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("{}" if name.endswith(".json") else "", encoding="utf-8")
            scripts = root / "scripts"
            scripts.mkdir()
            shutil.copyfile(ROOT / "scripts/consolidation_validate.sh", scripts / "consolidation_validate.sh")
            (root / "runtime.txt").write_text(text, encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True, capture_output=True)
            subprocess.run(["git", "add", "."], cwd=root, check=True, capture_output=True)
            return subprocess.run(["sh", "scripts/consolidation_validate.sh"], cwd=root, check=False, capture_output=True, text=True)

    def test_descriptive_key_marker_is_not_a_private_key(self):
        result = self.scan('Validator checks "BEGIN PRIVATE KEY"; no credential is present.')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_complete_pem_header_is_detected_without_logging_it(self):
        marker = "-----BEGIN " + "PRIVATE KEY-----"
        result = self.scan(marker + "\nsynthetic-test-material\n")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("possible secret material detected", result.stderr)
        self.assertNotIn(marker, result.stderr)
        self.assertIn("runtime.txt:1", result.stderr)

    def test_openai_signature_is_detected_without_logging_value(self):
        value = "sk-" + "a" * 32
        result = self.scan(value)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(value, result.stderr)
        self.assertIn("runtime.txt:1", result.stderr)

    def test_github_signature_is_detected_without_logging_value(self):
        value = "ghp_" + "b" * 35
        result = self.scan(value)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(value, result.stderr)

    def test_aws_signature_is_detected_without_logging_value(self):
        value = "AKIA" + "1" * 16
        result = self.scan(value)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(value, result.stderr)
