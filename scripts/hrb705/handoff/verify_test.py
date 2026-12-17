import hashlib
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import verify


class TestDelivery(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "test.zip"
        with ZipFile(self.path, "w") as archive:
            archive.writestr("one", "example")
        self.catalog = {
            "packages": {self.path.name: {
                "sha256": hashlib.sha256(self.path.read_bytes()).hexdigest(), "files": 1}},
            "references": {},
        }

    def test_exact(self):
        self.assertEqual(verify.verify(self.path, self.catalog)["state"], "BYTES_MATCH")

    def test_changed(self):
        self.path.write_bytes(self.path.read_bytes() + b"x")
        with self.assertRaisesRegex(ValueError, "DIGEST_MISMATCH"):
            verify.verify(self.path, self.catalog)

    def test_unknown(self):
        with self.assertRaisesRegex(ValueError, "UNKNOWN_PACKAGE"):
            verify.verify(self.path)

    def test_missing(self):
        self.path.unlink()
        with self.assertRaisesRegex(ValueError, "REGULAR_FILE_REQUIRED"):
            verify.verify(self.path, self.catalog)

    def test_count(self):
        self.catalog["packages"][self.path.name]["files"] = 2
        with self.assertRaisesRegex(ValueError, "MEMBER_LIST_MISMATCH"):
            verify.verify(self.path, self.catalog)

    def test_reference(self):
        self.catalog["references"][self.path.name] = {"one": "catalog.json"}
        with self.assertRaisesRegex(ValueError, "REFERENCE_MISMATCH"):
            verify.verify(self.path, self.catalog)

    def test_host_source_only(self):
        host = verify.HERE.parent / "inspect-host.sh"
        self.assertEqual(verify.verify(host)["state"], "BYTES_MATCH")

    def test_archived_references(self):
        for refs in verify.CATALOG["references"].values():
            for relative in refs.values():
                ref = verify.HERE / relative
                self.assertTrue(ref.is_file())
                self.assertTrue(ref.resolve().is_relative_to(verify.HERE))


if __name__ == "__main__":
    unittest.main()
