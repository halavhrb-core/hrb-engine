"""Offline regression tests. Run python3 -IB scripts/hrb705/ci_test.py."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ci


class TestCanonical(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_all_33_real_steps_and_service_substitutions(self):
        definitions = ci.jobs(ci.ROOT)
        counts = []
        for job in definitions.values():
            bodies = [ci.translate(s['run']) for s in job['steps'] if 'run' in s]
            counts.append(len(bodies))
            for body in bodies:
                subprocess.run(['bash', '-n', '-c', body], check=True)
                for fixed in ['docker run', '127.0.0.1:5432', '127.0.0.1:4222', 'hrb_ci', '/tmp/hrb-ci']:
                    self.assertNotIn(fixed, body)
        self.assertEqual(counts, [3, 1, 2, 24, 3])

    def test_broker_version_and_command_errors(self):
        for version, reason in [('nats-server: v2.10.24\n', None),
                                ('nats-server: v2.14.0', 'NATS_VERSION_REQUIRED'),
                                ('other v2.10.24', 'NATS_VERSION_UNRECOGNIZED')]:
            with self.subTest(version=version), patch.object(ci.sp, 'check_output', return_value=version):
                self.assertEqual(ci.broker_blocker({}, {}, False), reason)
        for error in (FileNotFoundError(), subprocess.CalledProcessError(1, 'nats-server'),
                      subprocess.TimeoutExpired('nats-server', 10)):
            with patch.object(ci.sp, 'check_output', side_effect=error):
                self.assertEqual(ci.broker_blocker({}, {}, False), 'NATS_UNAVAILABLE')

    def test_broker_failure_keeps_later_steps_and_never_passes(self):
        source, dest, tmp = [self.root/name for name in ('source', 'dest', 'tmp')]
        for folder in (source, dest, tmp):
            folder.mkdir()
        broker = next(step for step in ci.jobs(ci.ROOT)['quality']['steps']
                      if 'docker run' in step.get('run', ''))
        job = {'timeout-minutes':1, 'steps':[broker, {'run':'printf reached'}]}
        receipt = dict(sha='a'*40, run_id='1', scope='archive')
        record = dict(id='workflow-definitions', steps=[], artifacts={})
        with patch.object(ci.sp,'check_output',side_effect=['v24.0.0', 'nats-server: v2.14.0']):
            ci.job_run(record, job, source, dest, tmp, receipt, False)
        first, second = record['steps']
        self.assertEqual(record['status'], 'FAIL')
        self.assertEqual(first['blocked'], 'NATS_VERSION_REQUIRED')
        self.assertNotIn('exit', first)
        self.assertNotIn('ok', first)
        self.assertEqual(first['log_sha256'], ci.digest(dest/'01.log'))
        self.assertTrue(second['ok'])
        self.assertEqual((dest/'02.log').read_text(), 'reached')

    def test_workflow_pin(self):
        path = self.root/ci.YAML
        path.parent.mkdir(parents=True)
        path.write_bytes((ci.ROOT/ci.YAML).read_bytes() + b'\n# drift')
        with self.assertRaisesRegex(ValueError, 'workflow'):
            ci.jobs(self.root)

    def test_advisory_scope_freshness_and_pin(self):
        lock = self.root/'pnpm-lock.yaml'
        lock.write_bytes(b'lock')
        query = b'tree'
        counts = {'low':0,'moderate':0,'high':1,'critical':0}
        report = dict(metadata=dict(vulnerabilities=counts),advisories={'1':{'severity':'high'}})
        raw = json.dumps(dict(observed_unix=200000, request_sha256=sha256(query).hexdigest(),
                              pnpm_lock_sha256=ci.digest(lock), report=report)).encode()
        pin = sha256(raw).hexdigest()
        self.assertEqual(ci.advisory(raw,pin,lock,query,200001),report)
        for inputs in [(raw,pin,lock,query,300000),(raw,pin,lock,query,199999),
                       (raw,pin,lock,b'other',200001),(raw+b' ',pin,lock,query,200001)]:
            with self.assertRaises(ValueError):
                ci.advisory(*inputs)
        lock.write_bytes(b'new lock')
        with self.assertRaises(ValueError):
            ci.advisory(raw,pin,lock,query,200001)

    def test_log_skips(self):
        sample = 'ℹ pass 4\n# pass 6\n# skipped 2\nℹ cancelled 1\nRan 5 tests in 1s\nOK (skipped=1)\n Tests 6 passed | 4 skipped'
        self.assertEqual(ci.metrics(sample), dict(node_pass=10,python_tests=5,skips=8))

    def test_store_copied_and_symlinks_rejected(self):
        store = self.root/'cache'
        store.mkdir()
        (store/'f').write_bytes(b'cached')
        copy = self.root/'private'
        ci.private_store(str(store),copy)
        self.assertEqual(ci.tree_hash(store),ci.tree_hash(copy))
        (copy/'f').write_bytes(b'changed')
        self.assertNotEqual(ci.tree_hash(store),ci.tree_hash(copy))
        (store/'bad').symlink_to(copy/'f')
        with self.assertRaises(ValueError):
            ci.tree_hash(store)
        with self.assertRaises(ValueError):
            ci.private_store(str(store),self.root/'other')

    def test_failed_command_keeps_failure(self):
        log = self.root/'log'
        self.assertEqual(ci.shell('exit 7', {}, self.root, log, 3, False),7)
        self.assertNotEqual(ci.shell('false | true', {}, self.root, log, 3, True),0)


if __name__ == '__main__':
    unittest.main()
