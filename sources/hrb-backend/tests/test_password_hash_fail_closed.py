from unittest import TestCase
from unittest.mock import patch

from passlib.exc import UnknownHashError
from passlib.hash import bcrypt

from app.security import get_password_hash, get_updated_password_hash, verify_password


class PasswordHashFailureTests(TestCase):
    def test_new_hashes_do_not_truncate_after_72_bytes(self):
        shared_prefix = "a" * 72
        original = f"{shared_prefix}x"
        different_suffix = f"{shared_prefix}y"

        password_hash = get_password_hash(original)

        self.assertTrue(password_hash.startswith("$bcrypt-sha256$"))
        self.assertTrue(verify_password(original, password_hash))
        self.assertFalse(verify_password(different_suffix, password_hash))

    def test_legacy_hash_is_selected_for_rehash_only(self):
        legacy_hash = bcrypt.hash("legacy-valid-password")
        current_hash = get_password_hash("current-valid-password")

        replacement = get_updated_password_hash(
            "legacy-valid-password",
            legacy_hash,
        )

        self.assertIsNotNone(replacement)
        self.assertTrue(verify_password("legacy-valid-password", replacement))
        self.assertIsNone(
            get_updated_password_hash("current-valid-password", current_hash)
        )

    def test_legacy_bcrypt_hashes_remain_compatible(self):
        legacy_hash = bcrypt.hash("legacy-valid-password")

        self.assertTrue(verify_password("legacy-valid-password", legacy_hash))
        self.assertFalse(verify_password("wrong-password", legacy_hash))

    def test_unknown_hash_format_fails_closed(self):
        with patch(
            "app.security.pwd_context.verify",
            side_effect=UnknownHashError("unsupported hash"),
        ):
            self.assertFalse(verify_password("password", "invalid-hash"))

    def test_malformed_hash_value_fails_closed(self):
        with patch(
            "app.security.pwd_context.verify",
            side_effect=ValueError("malformed hash"),
        ):
            self.assertFalse(verify_password("password", "malformed-hash"))
