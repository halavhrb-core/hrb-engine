from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from pydantic import ValidationError

from app.config import Settings


class ConfigurationSecurityTests(unittest.TestCase):
    def test_development_defaults_remain_available_for_local_work(self) -> None:
        settings = Settings(_env_file=None, environment="development")
        self.assertEqual(settings.environment, "development")
        self.assertTrue(settings.development_features_enabled)

    def test_production_rejects_all_known_unsafe_defaults(self) -> None:
        with (
            patch.dict(os.environ, {}, clear=True),
            self.assertRaises(ValidationError) as caught,
        ):
            Settings(_env_file=None, environment="production")

        message = str(caught.exception)
        self.assertIn("SECRET_KEY", message)
        self.assertIn("OWNER_PASSWORD", message)
        self.assertIn("DATABASE_URL", message)
        self.assertIn("SYNC_DATABASE_URL", message)
        self.assertNotIn("ChangeMe123!", message)
        self.assertNotIn("postgres:postgres@", message)

    def test_production_accepts_explicit_non_default_credentials(self) -> None:
        settings = Settings(
            _env_file=None,
            environment="production",
            secret_key="a-secure-random-secret-key-with-more-than-32-characters",
            owner_password="a-unique-bootstrap-password",
            database_url="postgresql+asyncpg://hrb_app:db-secret@postgres:5432/hrb",
            sync_database_url="postgresql://hrb_app:db-secret@postgres:5432/hrb",
        )

        self.assertEqual(settings.environment, "production")
        self.assertFalse(settings.development_features_enabled)

    def test_non_positive_access_token_expiry_is_rejected(self) -> None:
        for value in (0, -1):
            with self.subTest(value=value):
                with self.assertRaises(ValidationError):
                    Settings(
                        _env_file=None,
                        environment="development",
                        access_token_expire_minutes=value,
                    )


if __name__ == "__main__":
    unittest.main()
