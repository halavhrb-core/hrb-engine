"""Offline R5 gate tests. Host commands are replaced before orchestration starts."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import r5_host as h

SHA, PIN = 'a'*40, 'b'*64


def public():
    keys = ('publicAlive publicHome publicLogin versionService actualShaKnown releaseMatchesExpected '
            'assetDigestKnown postgres releaseIdentity mapsServerDeferred sameRelease readiness '
            'embeddedHeadMatchesExpected')
    return {'pass': True, 'expectedSha': SHA, 'deployedSha': SHA, 'embeddedHead': SHA, 'failures': [],
            'origin': h.ORIGIN, 'observedAt': '2026-12-17T09:10:02Z', 'checks': dict.fromkeys(keys.split(), True),
            'httpStatus': dict(version=200, health=200, readiness=200)}


class Gates(unittest.TestCase):
    def test_wrong_host_blocks_before_lock_or_writes(self):
        with patch.object(h.socket, 'gethostname', return_value='offline'), patch('builtins.open') as write:
            with self.assertRaisesRegex(ValueError, 'HOST_ONLY'):
                h.host(SHA, 'apply')
            write.assert_not_called()

    def test_status_cannot_override_missing_pages_or_drift(self):
        d = public()
        h.check_public(d, SHA)
        for obj, key, bad in [(d, 'expectedSha', 'c'*40), (d, 'embeddedHead', None),
                              (d['checks'], 'publicLogin', False), (d['checks'], 'publicHome', 1),
                              (d['httpStatus'], 'health', 526), (d['httpStatus'], 'readiness', 403),
                              (d['checks'], 'mapsServerDeferred', False), (d['checks'], 'postgres', False)]:
            with self.subTest(key=key), patch.dict(obj, {key:bad}), self.assertRaises(ValueError):
                h.check_public(d, SHA)

    def test_ci_only_never_accepts_production_or_deploys(self):
        job = Mock(mode='ci', sha=SHA, data={})
        job.ci.exists.return_value = False
        with patch.object(h, 'check_ci', return_value={'jobs':5,'steps':33}), patch.object(h.r4,'canonical') as ref:
            h.execute(job)
            ref.assert_called_once_with(SHA, True)
        job.run_ci.assert_called_once()
        job.deploy.assert_not_called()
        self.assertFalse(job.data['production_accepted'])

    def test_ci_revalidation_failure_never_deploys(self):
        job = Mock(mode='apply', sha=SHA, data={})
        job.ci.exists.return_value = True
        with patch.object(h, 'check_ci', side_effect=ValueError('CI_TOTALS')), self.assertRaisesRegex(ValueError,'CI_TOTALS'):
            h.execute(job)
        job.run_ci.assert_not_called()
        job.deploy.assert_not_called()

    def test_canonical_change_after_ci_never_deploys(self):
        job = Mock(mode='apply', sha=SHA, data={})
        with patch.object(h,'check_ci'), patch.object(h.r4,'canonical', side_effect=ValueError('REF_CHANGED')) as ref:
            with self.assertRaisesRegex(ValueError, 'REF_CHANGED'):
                h.execute(job)
            ref.assert_called_once_with(SHA, False)
        job.deploy.assert_not_called()

    def test_no_partial_stale_or_tampered_ci(self):
        with tempfile.TemporaryDirectory() as tmp:
            ci = Path(tmp)
            job = Mock(sha=SHA, ci=ci, settings={'HRB_CI_AUDIT_SHA256':PIN})
            log = ci/'quality'/'01.log'
            log.parent.mkdir()
            log.write_text('test data')
            step = dict(log_sha256=h.file_sha(log), audit_sha256=PIN, high_critical=0)
            doc = dict(passed=5, failed=0, steps_passed=33, steps_failed=0, skipped=0, test_skips=0,
                       hosted=False, jobs=[dict(id='quality',steps=[step])])
            def verify():
                h.r4.save(ci/'receipt.json', doc)
                return h.check_ci(job)
            with patch.object(h.r4,'trust'), patch.object(h.r4,'verify_ci', return_value=dict(
                    HRB_CI_RECEIPT_SHA256=PIN, HRB_BUILD_SHA256=PIN)):
                self.assertEqual(verify()['steps'], 33)
                for target, key, bad in ((doc,'passed',3), (doc,'steps_passed',14), (doc,'skipped',1),
                                         (doc,'steps_failed',1), (doc,'test_skips',1), (step,'audit_sha256','0'*64)):
                    with self.subTest(key=key), patch.dict(target,{key:bad}), self.assertRaises(ValueError):
                        verify()
                log.write_text('changed')
                with self.assertRaisesRegex(ValueError, 'CI_LOG_DRIFT'):
                    verify()

    def test_failed_reason_is_sanitized(self):
        self.assertEqual(h.reason(ValueError('AUTH_MISSING')), 'AUTH_MISSING')
        self.assertEqual(h.reason(ValueError('private text in error')), 'ValueError')


class Cutover(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        home = Path(root)
        self.enterContext(patch.multiple(h.r4, HOME=home, CURRENT=home/'current', RELEASES=home/'versions'))
        self.enterContext(patch.object(h.r4,'read_settings', return_value={}))
        self.enterContext(patch.object(h.r4,'canonical'))
        self.enterContext(patch.object(h.r4,'run', side_effect=self.command))
        self.enterContext(patch.object(h.r4.Launch,'wait_ready'))
        self.enterContext(patch.object(h.r4.Launch,'source_verify'))
        self.enterContext(patch.object(h.r4.Launch,'probe'))
        self.job = h.Release(SHA,'apply')
        self.job.root.mkdir(parents=True)
        self.job.old = home/'old'
        self.job.old.mkdir()
        h.r4.CURRENT.symlink_to(self.job.old)
        self.job.data.update(ci=PIN, build=PIN, ci_verified=dict(receipt_sha256=PIN,build_sha256=PIN))
        self.job.env['HRB_BUILD_SHA256'] = PIN
        self.job.database = Mock(last=dict(executed=79,already_present_verified=1))
        self.job.database.rehearse.return_value = self.artifact('schema.dump')
        self.job.database.cutover.return_value = self.artifact('pre-cutover.dump')
        self.digest = self.artifact('registry.json')
        self.enterContext(patch.object(h.r4,'trust',return_value=self.job.state/'registry.json'))
        h.r4.save(self.job.state/'origin-probe.json', dict(certificate=PIN,assetDigest=PIN,successful_requests=23))
        self.events = []
        self.change = None

    def artifact(self, name):
        f = self.job.state/name
        f.write_text('test-'+name)
        return h.file_sha(f)

    def command(self, *args, **kwargs):
        if args[0] == 'systemctl':
            self.assertIn(args[-1], (h.r4.FRONTEND, h.r4.PLATFORM))
            self.events.append(args[1]+' '+args[-1])
            return ''
        if args[0] == 'node':
            self.assertEqual(args[1], 'scripts/verify-public-release.mjs')
            self.assertEqual(args[-1], SHA)
            self.assertTrue(0 < kwargs['timeout'] <= 5)
            self.events.append('public')
            record = public()
            if self.change == 'route' and self.events.count('public') == 2:
                record['checks']['publicLogin'] = False
            return json.dumps(record)
        self.assertEqual(args[0], 'bash')
        tag = Path(args[1]).stem+args[2]
        self.events.append(tag)
        if tag == 'n8n--dry-run':
            return json.dumps(dict(workflow_sha256=PIN))
        if tag == 'live--verify':
            proof = dict(status='SUCCEEDED',mode='AUTHORIZED_LOCAL',synthetic=False,count=29,
                         operations=841,guard_accepted=841,foreign_rejected=841,
                         scope='LOCAL_COMPUTATION',live_business_execution=True,external_calls=0,
                         day=h.dt.datetime.now(h.ZoneInfo('Asia/Riyadh')).date().isoformat(),
                         build=PIN,build_sha256=PIN,workflow_sha256=PIN,sha=SHA,cycles=1,
                         dispatched=False,evidence_sha256=PIN,operations_sha256=PIN)
            if self.change == 'short': proof['guard_accepted']=840
            if self.change == 'synthetic': proof['synthetic']=True
            if self.change == 'foreign': proof['foreign_rejected']=840
            if self.change == 'cloud': proof['external_calls']=1
            return json.dumps(proof)
        data = dict(verified=106, expected=h.COUNTS, digest=self.digest, registered=73,
                    inserted=73 if tag=='registry--apply' else 0, **h.SCHEDULE, published=2,
                    day='2026-12-18', build=PIN, media_restarts=0, slices=3, workers_checked=2, media_checked=1)
        if self.change == 'schedule' and tag == 'n8n--activate':
            data['hour'] = 10
        if self.change == 'days' and tag == 'n8n--activate':
            data['max_days'] = 101
        if self.change == 'media':
            data['media_checked'] = 0
        return json.dumps(data)

    def start(self):
        with patch.object(self.job,'prepare', side_effect=lambda: self.job.component('registry','check')):
            try:
                self.job.deploy()
            except BaseException:
                self.job.rollback()
                raise

    def test_valid_double_probe_before_registration(self):
        self.start()
        self.assertEqual(self.events[-3:], ['public','live--verify','registry--apply'])
        self.assertEqual(self.events.count('public'), 2)
        self.assertEqual(self.job.data['registry']['registered'],73)
        self.assertEqual(self.job.data['n8n']['planned_operations'],841)
        self.assertEqual(self.job.data['n8n']['timezone'],'Asia/Riyadh')
        self.assertFalse(self.job.pending)

    def block(self, reason):
        with self.assertRaisesRegex(ValueError,reason):
            self.start()
        self.assertNotIn('registry--apply',self.events)
        self.assertIn('n8n--rollback',self.events)
        self.assertEqual(self.job.old, h.r4.CURRENT.resolve())

    def test_unadmitted_operation_blocks_registration(self):
        self.change='short'
        self.block('LIVE_DAILY_MISMATCH')

    def test_synthetic_proof_blocks_registration(self):
        self.change='synthetic'
        self.block('LIVE_DAILY_MISMATCH')

    def test_incomplete_isolation_blocks_registration(self):
        self.change='foreign'
        self.block('LIVE_DAILY_MISMATCH')

    def test_cloud_call_blocks_registration(self):
        self.change='cloud'
        self.block('LIVE_DAILY_MISMATCH')

    def test_second_login_probe_fails(self):
        self.change = 'route'
        self.block('PUBLIC_CHECK_INCOMPLETE')

    def test_schedule_drift_fails(self):
        self.change = 'schedule'
        self.block('SCHEDULE_DRIFT')

    def test_cycle_cap_drift_fails(self):
        self.change = 'days'
        self.block('SCHEDULE_DRIFT')

    def test_missing_media_verification_fails(self):
        self.change = 'media'
        self.block('WORKER_UNVERIFIED')

    def test_missing_migration_fails(self):
        self.job.database.last['executed'] = 78
        self.block('MIGRATIONS_INCOMPLETE')

    def test_backup_drift_fails(self):
        (self.job.state/'schema.dump').write_text('changed')
        self.block('BACKUP_DRIFT')

    def test_changed_manifest_never_submitted(self):
        (self.job.state/'registry.json').write_text('changed')
        self.block('REVIEW_CHANGED')


if __name__ == '__main__':
    unittest.main()
