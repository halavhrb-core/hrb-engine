"""Launch contracts with private files and mock host adapters. No live commands."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import activate as a
import ci


SHA = 'a' * 40
PIN = 'b' * 64


class Receipts(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.folder = Path(scratch.name)
        self.enterContext(patch.dict(os.environ, HRB_CI_AUDIT_SHA256=PIN))
        self.dist = self.folder / 'dist'
        for name in ('index.js', 'public/index.html', 'smart-edge/hrb-smart-edge.mjs',
                     'smart-edge/hrb-camera-recovery.mjs', 'smart-edge/package.json'):
            f = self.dist / name
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(name)
        doc = dict(sha=SHA, status='PASS', scope='archive', passed=5, failed=0,
                   skipped=0, test_skips=0, steps_passed=33, steps_failed=0, steps_blocked=0,
                   hosted=False, jobs=[],
                   workflow_sha256=ci.PIN, dist_sha256=ci.tree_hash(self.dist))
        for name, job in ci.jobs(ci.ROOT).items():
            row = dict(id=name, status='PASS', artifacts={}, steps=[])
            for step in job['steps']:
                if 'run' in step:
                    log = self.folder / name / f"{len(row['steps']) + 1:02d}.log"
                    log.parent.mkdir(parents=True, exist_ok=True)
                    log.write_text('fixture log')
                    row['steps'].append(dict(ok=True, exit=0, skips=0, log_sha256=ci.digest(log),
                        local_sha256=ci.sha256(ci.translate(step['run']).encode()).hexdigest(),
                        source_sha256=ci.sha256(step['run'].encode()).hexdigest()))
                if step.get('uses') == 'actions/upload-artifact@v6':
                    for filename in step['with']['path'].splitlines():
                        f = self.folder / name / filename
                        f.parent.mkdir(parents=True, exist_ok=True)
                        f.write_text('fixture')
                        row['artifacts'][filename] = ci.digest(f)
            row['expected'] = len(row['steps'])
            doc['jobs'].append(row)
        doc['jobs'][3]['dist_sha256'] = doc['dist_sha256']
        doc['jobs'][3]['broker'] = ci.BROKER
        doc['jobs'][-1]['steps'][-1].update(audit_sha256=PIN, high_critical=0)
        self.doc = doc

    def verify(self):
        a.save(self.folder / 'receipt.json', self.doc)
        return a.verify_ci(self.folder, SHA, ci.PIN)

    def test_full_receipt_matches_runner_tree_and_pins(self):
        r = self.verify()
        self.assertEqual(r['HRB_CI_RECEIPT_SHA256'], ci.digest(self.folder/'receipt.json'))
        self.assertEqual(r['HRB_BUILD_SHA256'], ci.tree_hash(self.dist))
        self.assertEqual(r['HRB_ASSET_DIGEST'], ci.digest(self.dist/'public/index.html'))

    def test_dry_partial_and_changed_identity_rejected(self):
        for key, bad in [('status','DRY_RUN'), ('scope','partial'), ('sha','1'*40),
                         ('hosted',True), ('steps_passed',32), ('steps_failed',1), ('steps_blocked',1),
                         ('workflow_sha256','2'*64), ('passed',4), ('test_skips',1)]:
            with self.subTest(field=key), patch.dict(self.doc, {key:bad}), self.assertRaises(ValueError):
                self.verify()

    def test_changed_job_set_or_false_pass_rejected(self):
        jobs = self.doc['jobs']
        for obj, key, value in [(jobs[0],'id',jobs[1]['id']),
                                (jobs[3],'broker','nats-server: v2.14.0'),
                                (jobs[3]['steps'][16],'blocked','NATS_VERSION_REQUIRED'),
                                (jobs[3]['steps'][16],'local_sha256','0'*64),
                                (jobs[3]['steps'][0],'exit',1),
                                (jobs[2]['steps'][0],'skips',1),
                                (jobs[4]['steps'][-1],'high_critical',1),
                                (jobs[4]['steps'][-1],'audit_sha256','')]:
            with self.subTest(field=key), patch.dict(obj,{key:value}), self.assertRaises(ValueError):
                self.verify()

    def test_missing_or_changed_command_log_rejected(self):
        log = self.folder/'quality/17.log'
        log.write_text('changed')
        with self.assertRaisesRegex(ValueError,'CI_LOG_DRIFT'):
            self.verify()
        log.unlink()
        with self.assertRaisesRegex(ValueError,'CI_LOG_DRIFT'):
            self.verify()

    def test_changed_artifact_rejected(self):
        (self.folder/'postgresql-contract/artifacts/postgresql-contract.json').write_text('changed')
        with self.assertRaises(ValueError):
            self.verify()

    def test_changed_build_rejected(self):
        (self.dist/'index.js').write_text('changed')
        with self.assertRaises(ValueError):
            self.verify()

    def test_new_symlink_in_build_rejected(self):
        (self.dist/'link').symlink_to(self.dist/'index.js')
        with self.assertRaises(ValueError):
            self.verify()


class Orchestration(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        home = Path(scratch.name)
        self.enterContext(patch.multiple(a, HOME=home, CURRENT=home/'current', RELEASES=home/'versions'))
        self.old = home/'old'
        self.old.mkdir()
        a.CURRENT.symlink_to(self.old)
        self.events = []
        self.fault = None
        self.enterContext(patch.object(a, 'read_settings', return_value={'HRB_CI_AUDIT_SHA256':PIN}))
        self.enterContext(patch.object(a, 'canonical'))
        self.enterContext(patch.object(a, 'trust'))
        self.enterContext(patch.object(a, 'run', side_effect=self.command))
        self.enterContext(patch.object(a.Launch, 'wait_ready', return_value=None))
        self.enterContext(patch.object(a.Launch, 'source_verify', return_value=None))
        self.enterContext(patch.object(a.Launch, 'probe', side_effect=lambda:self.event('probe')))
        self.job = a.Launch(SHA, 'apply')
        self.job.root.mkdir(parents=True)
        self.job.old = self.old
        self.job.env.update(HRB_BUILD_SHA256='3'*64)
        self.job.database = Mock(last=80)
        self.job.database.rehearse.side_effect = lambda:self.event('rehearse')
        self.job.database.cutover.side_effect = lambda:self.event('cutover')
        self.addCleanup(self.check_no_media_change)

    def check_no_media_change(self):
        for event in self.events:
            if event.startswith('systemctl'):
                self.assertIn(event.split()[-1], [a.PLATFORM, a.FRONTEND])

    def event(self, tag):
        self.events.append(tag)
        if tag == self.fault:
            raise ValueError('FIXTURE_FAILURE')
        return tag

    def command(self, *cmd, **kwargs):
        if cmd[0] == 'systemctl':
            self.event(' '.join(cmd))
            return ''
        self.assertEqual(cmd[0], 'bash')
        tag = Path(cmd[1]).stem + ':' + cmd[2].removeprefix('--')
        self.event(tag)
        return json.dumps(dict(agents=29, operations=841, schedules=1,
                               verified=106, registered=73, tasks=11, capabilities=33))

    def launch(self, fail=None):
        self.fault = fail
        with patch.object(self.job, 'prepare', return_value=None):
            try:
                self.job.deploy()
            except BaseException:
                self.job.rollback()
                raise

    def test_ci_mismatch_before_cutover(self):
        with patch.object(self.job, 'isolate'), patch.object(a, 'verify_ci', side_effect=ValueError('CI_NOT_ACCEPTED')):
            with self.assertRaisesRegex(ValueError, 'CI_NOT_ACCEPTED'):
                self.job.deploy()
        self.assertFalse(self.events)
        self.assertEqual(a.CURRENT.resolve(), self.old)

    def test_changed_advisory_blocks_before_platform_stop(self):
        self.job.ci.mkdir()
        a.save(self.job.ci/'receipt.json', dict(jobs=[dict(steps=[dict(audit_sha256='d'*64)])]))
        ci_result = dict(HRB_BUILD_SHA256='c'*64, HRB_CI_RECEIPT_SHA256='9'*64)
        with patch.object(self.job, 'isolate'), patch.object(a, 'verify_ci', return_value=ci_result):
            with self.assertRaisesRegex(ValueError, 'AUDIT_DRIFT'):
                self.job.deploy()
        self.assertFalse(self.events)
        self.assertEqual(a.CURRENT.resolve(), self.old)

    def test_success_requires_gate_before_cutover_and_double_probe_before_registry(self):
        self.launch()
        self.assertEqual(self.events.count('probe'), 2)
        positions = [self.events.index(e) for e in ['n8n:prepare', 'n8n:gate',
                     'systemctl stop '+a.PLATFORM, 'cutover', 'probe','n8n:activate', 'registry:apply']]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(self.events[-2:], ['probe', 'registry:apply'])
        self.assertEqual(a.CURRENT.resolve(), self.job.root)
        self.assertFalse(self.job.pending)

    def reject(self, stage, expected):
        with self.assertRaisesRegex(ValueError, 'FIXTURE_FAILURE'):
            self.launch(stage)
        self.assertEqual(self.job.data['status'],'BLOCKED')
        self.assertEqual(self.job.data['rollback_failures'],[])
        self.assertEqual(a.CURRENT.resolve(), self.old)
        self.assertEqual([e for e in self.events if e.endswith(':rollback')],expected)
        if stage in ('n8n:activate','registry:apply'):
            self.assertLess(self.events.index('n8n:rollback'), self.events.index('systemctl restart '+a.PLATFORM))
        if stage != 'registry:apply':
            self.assertNotIn('registry:apply', self.events)
        if stage in ('rehearse','origin:apply','n8n:prepare','n8n:gate'):
            self.assertFalse(any(e.startswith('systemctl') for e in self.events))
        else:
            for service in [a.PLATFORM, a.FRONTEND]:
                self.assertIn('systemctl restart '+service, self.events)

    def test_failed_db_rehearsal_never_stops_platform(self):
        self.reject('rehearse', ['n8n:rollback'])

    def test_failed_tls_reverts_origin(self):
        self.reject('origin:apply', ['origin:rollback','n8n:rollback'])

    def test_failed_n8n_import_reverts_before_cutover(self):
        self.reject('n8n:prepare', ['n8n:rollback'])

    def test_failed_n8n_gate_reverts_before_cutover(self):
        self.reject('n8n:gate', ['n8n:rollback'])

    def test_failed_db_cutover_recovers_application(self):
        self.reject('cutover', ['origin:rollback','n8n:rollback'])

    def test_failed_probe_reverts_application(self):
        self.reject('probe', ['origin:rollback','n8n:rollback'])

    def test_failed_activation_reverts_application(self):
        self.reject('n8n:activate', ['n8n:rollback','origin:rollback'])

    def test_failed_registration_reverts_application(self):
        self.reject('registry:apply', ['n8n:rollback','origin:rollback'])


if __name__ == '__main__':
    unittest.main()
