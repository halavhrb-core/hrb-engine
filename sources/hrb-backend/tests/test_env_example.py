from pathlib import Path
from unittest import TestCase


class EnvironmentExampleTests(TestCase):
    def test_env_example_has_no_api_key_shaped_placeholder(self):
        env_example = (
            Path(__file__).resolve().parents[1] / ".env.example"
        ).read_text(encoding="utf-8")

        self.assertNotIn("OPENAI_API_KEY=sk-", env_example)
