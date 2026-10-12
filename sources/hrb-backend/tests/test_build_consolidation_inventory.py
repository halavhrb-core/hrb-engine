from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "scripts" / "build_consolidation_inventory.py"
spec = importlib.util.spec_from_file_location("inventory", SCRIPT)
assert spec and spec.loader
inventory = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = inventory
spec.loader.exec_module(inventory)


class InventoryTests(unittest.TestCase):
    def test_exact_duplicate_uses_source_priority(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            first = root / "first"
            second = root / "second"
            first.mkdir()
            second.mkdir()
            (first / "service.py").write_text("print('same')\n", encoding="utf-8")
            (second / "copy.py").write_text("print('same')\n", encoding="utf-8")

            result = inventory.build_inventory(
                [
                    inventory.Source("parent", first, 0),
                    inventory.Source("source", second, 1),
                ],
                1024 * 1024,
            )

            self.assertEqual(result["summary"]["exact_duplicate_groups"], 1)
            decisions = {
                (row["repository"], row["path"]): row["proposed_decision"]
                for row in result["files"]
            }
            self.assertEqual(decisions[("parent", "service.py")], "CANONICAL_CANDIDATE")
            self.assertEqual(decisions[("source", "copy.py")], "REJECT_EXACT_DUPLICATE")

    def test_normalized_duplicate_detects_format_only_difference(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            first = root / "first"
            second = root / "second"
            first.mkdir()
            second.mkdir()
            (first / "a.md").write_bytes(b"# Title\r\n\r\nBody   \r\n")
            (second / "b.md").write_text("# Title\n\nBody\n", encoding="utf-8")

            result = inventory.build_inventory(
                [inventory.Source("a", first, 0), inventory.Source("b", second, 1)],
                1024 * 1024,
            )
            self.assertEqual(result["summary"]["normalized_duplicate_groups"], 1)

    def test_secret_rule_is_reported_without_secret_value(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            repo = root / "repo"
            repo.mkdir()
            secret = "sk-" + "abcdefghijklmnopqrstuvwxyz123456"
            (repo / "config.py").write_text(
                f"OPENAI_API_KEY = '{secret}'\n", encoding="utf-8"
            )

            result = inventory.build_inventory(
                [inventory.Source("repo", repo, 0)], 1024 * 1024
            )
            encoded = json.dumps(result)
            self.assertNotIn(secret, encoded)
            row = result["files"][0]
            self.assertIn("openai_style_key", row["risk_flags"])
            self.assertEqual(row["proposed_decision"], "QUARANTINE")

    def test_empty_file_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            repo = root / "repo"
            repo.mkdir()
            (repo / "idea.txt").write_text("   \n", encoding="utf-8")
            result = inventory.build_inventory(
                [inventory.Source("repo", repo, 0)], 1024 * 1024
            )
            self.assertEqual(result["files"][0]["proposed_decision"], "REJECT_EMPTY")

    def test_domain_inference(self) -> None:
        self.assertEqual(
            inventory.infer_domain("client/src/pages/logistics/Shipments.tsx"),
            "logistics",
        )
        self.assertEqual(
            inventory.infer_domain("governance/COMPLIANCE_GATE.md"),
            "governance",
        )


if __name__ == "__main__":
    unittest.main()
