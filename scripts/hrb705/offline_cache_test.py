"""Regression tests for the offline cache intake helper."""
import base64
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import offline_cache as cache


class CacheTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.content, self.out = self.root / 'content', self.root / 'out'
        self.out.mkdir()
        raw = b'test bytes'
        digest = hashlib.sha512(raw)
        key = digest.hexdigest()
        self.file = self.content / 'sha512' / key[:2] / key[2:4] / key[4:]
        self.file.parent.mkdir(parents=True)
        self.file.write_bytes(raw)
        self.index = {'pkg@1.0.0': {'resolution': {
            'integrity': 'sha512-' + base64.b64encode(digest.digest()).decode()}}}

    def test_subset_is_not_a_release_store(self):
        unrelated = self.content / 'ignored'
        unrelated.write_text('unrelated')
        receipt = cache.collect(self.content, self.index, self.out)
        self.assertEqual(receipt['sri_verified'], 1)
        self.assertFalse(receipt['pnpm_install_verified'])
        self.assertFalse(receipt['allow_release'])
        self.assertFalse((self.out / 'content-v2/ignored').exists())
        self.assertEqual((self.out / 'content-v2' / self.file.relative_to(self.content)).read_bytes(),
                         self.file.read_bytes())

    def test_corrupt_input_never_published(self):
        self.file.write_bytes(b'drift')
        args = SimpleNamespace(mode='seed', output=self.root / 'target', repo=self.root, content=self.content)
        def project(_repo, work):
            work.mkdir()
            (work / 'pnpm-lock.yaml').write_text(json.dumps({'packages': self.index}))
        with patch.object(cache, 'project', project), self.assertRaisesRegex(ValueError, 'SRI mismatch'):
            cache.prepare(args)
        self.assertFalse(args.output.exists())

    def test_missing_is_reported_not_invented(self):
        self.file.unlink()
        receipt = cache.collect(self.content, self.index, self.out)
        self.assertEqual(receipt['missing_packages'], ['pkg@1.0.0'])
        self.assertEqual(receipt['sri_verified'], 0)

    def test_indirect_input_rejected(self):
        renamed = self.file.parent.rename(self.root / 'other')
        self.file.parent.symlink_to(renamed, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'symlink'):
            cache.collect(self.content, self.index, self.out)

    def test_frozen_tree_rejects_drift_and_link(self):
        pin = cache.ci.tree_hash(self.content)
        target = self.root / 'copy'
        cache.pinned_copy(self.content, target, pin)
        self.assertEqual(cache.ci.tree_hash(target), pin)
        self.file.write_text('drift')
        with self.assertRaisesRegex(ValueError, 'pin'):
            cache.pinned_copy(self.content, self.root / 'other', pin)
        (self.content / 'bad').symlink_to(self.file)
        with self.assertRaisesRegex(ValueError, 'unsafe tree'):
            cache.pinned_copy(self.content, self.root / 'other', pin)

    def test_binding_freshness_and_pin(self):
        audit = self.root / 'audit'
        sample = dict(pnpm_lock_sha256=cache.PINS['pnpm-lock.yaml'],
                      request_sha256=cache.REQUEST, observed_unix=int(time.time()))
        for override in [dict(request_sha256='x'), dict(pnpm_lock_sha256='x'),
                         dict(observed_unix=time.time() + 600), dict(observed_unix=time.time() - 86401)]:
            audit.write_text(json.dumps({**sample, **override}))
            with self.assertRaises(ValueError):
                cache.copy_advisory(audit, cache.ci.digest(audit), self.out)
        audit.write_text(json.dumps(sample))
        with self.assertRaisesRegex(ValueError, 'digest'):
            cache.copy_advisory(audit, '0' * 64, self.out)
        self.assertEqual(list(self.out.iterdir()), [])

    def test_reject_old_output(self):
        with self.assertRaisesRegex(ValueError, 'already exists'):
            cache.prepare(SimpleNamespace(output=self.out))

    def test_project_pin_rejects_changed_package(self):
        (self.root / 'package.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'input drift'):
            cache.project(self.root, self.out)

    def test_no_stage_without_all_proofs(self):
        args = SimpleNamespace(mode='stage', output=self.root / 'target', repo=self.root,
                               store=self.content, wheels=self.content, audit=self.file,
                               store_sha256=cache.ci.tree_hash(self.content),
                               wheels_sha256=cache.ci.tree_hash(self.content), audit_sha256='0' * 64)
        with patch.object(cache.os, 'geteuid', return_value=1000), patch.object(cache, 'project'), \
                patch.object(cache, 'copy_advisory'), \
                patch.object(cache, 'verify_inputs', side_effect=ValueError('audit rejected')), \
                self.assertRaisesRegex(ValueError, 'audit rejected'):
            cache.prepare(args)
        self.assertFalse(args.output.exists())


if __name__ == '__main__':
    unittest.main()
