from unittest import TestCase

from app.storage import MAX_STORED_FILENAME_CHARS, clean_filename


class StoredFilenameLimitTests(TestCase):
    def test_long_filename_is_bounded_and_preserves_short_extension(self):
        cleaned = clean_filename(f"{'a' * 300}.pdf")

        self.assertEqual(len(cleaned), MAX_STORED_FILENAME_CHARS)
        self.assertTrue(cleaned.endswith(".pdf"))

    def test_oversized_extension_is_not_forced_into_stored_name(self):
        cleaned = clean_filename(f"{'a' * 300}.{'x' * 40}")

        self.assertEqual(len(cleaned), MAX_STORED_FILENAME_CHARS)
        self.assertNotIn("." + ("x" * 40), cleaned)

    def test_normal_filename_is_only_sanitized(self):
        self.assertEqual(
            clean_filename("../../invoice 2026.pdf"),
            ".._.._invoice_2026.pdf",
        )
