from __future__ import annotations

import subprocess
import unittest
from pathlib import Path


class ConsolidationValidationTests(unittest.TestCase):
    def test_canonical_source_and_secret_hygiene_gate(self) -> None:
        repository = Path(__file__).resolve().parents[1]
        result = subprocess.run(
            ["sh", "scripts/consolidation_validate.sh"],
            cwd=repository,
            check=False,
            capture_output=True,
            text=True,
        )

        self.assertEqual(
            result.returncode,
            0,
            msg=f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}",
        )
        self.assertIn("Consolidation validation passed.", result.stdout)


if __name__ == "__main__":
    unittest.main()
