"""HRB705 R5. Offline CI and gated activation from a verified checkout."""
import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import re
import signal
import socket
import sys
import time
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import activate as r4
from postgres import need, file_sha
from ci import PIN, jobs

LIVE = 'HRB705-PRODUCTION-LIVE-RECEIPT.json'
ROUTES = ['/', '/login', '/api/health', '/api/version', '/ready']
COUNTS = {'task': 11, 'agent': 29, 'capability': 33}
SCHEDULE = dict(agents=29, operations=841, schedules=1, hour=9, minute=0, max_days=100)
ORIGIN = 'https://hrb.it.com'
HEX = r'[0-9a-f]{64}'


def matches(data, required, error):
    need(all(type(data.get(k)) is type(v) and data[k] == v for k, v in required.items()), error)


def check_plan():
    report = r4.dry_run()
    counts = [sum('run' in s for s in job['steps']) for job in jobs(r4.ROOT).values()]
    need(counts == [3, 1, 2, 24, 3], 'WORKFLOW_DRIFT')
    matches(report, dict(migration_files=80, workflow_sha256=PIN, production_writes=0,
                         external_requests=0, media_restarts=0), 'PLAN_DRIFT')
    parts = report['parts']
    matches(parts['n8n'], dict(SCHEDULE, timezone='Asia/Riyadh', workflows=2, remote_nodes=0,
                               mutations=0), 'SCHEDULE_DRIFT')
    matches(parts['registry'], dict(expected=COUNTS, inserted=0), 'CATALOG_DRIFT')
    matches(parts['resources'], dict(slices=3, media_restarts=0), 'SLICE_DRIFT')
    matches(parts['origin'], dict(host='hrb.it.com', routes=ROUTES, planned_requests=23, hosts=['hrb.it.com','server1.hrb.it.com']), 'ORIGIN_DRIFT')
    parts['daily'] = json.loads(r4.run('bash',HERE/'live.sh','--dry-run'))
    matches(parts['daily'],dict(agents=29,verified_operations=0,mutations=0,
                                live_business_execution=False), 'LIVE_PLAN_DRIFT')
    report.update(planned_routes=ROUTES, planned_steps=sum(counts), planned_jobs=len(counts),
                  planned_registrations=sum(COUNTS.values()), production_accepted=False)
    return report


def check_ci(job):
    r4.trust(job.ci, directory=True, private=True)
    evidence = r4.verify_ci(job.ci, job.sha, PIN)
    doc = json.loads((job.ci/'receipt.json').read_bytes())
    matches(doc, dict(passed=5, failed=0, steps_passed=33, steps_failed=0, skipped=0,
                      test_skips=0, hosted=False), 'CI_TOTALS')
    audit = doc['jobs'][-1]['steps'][-1]
    matches(audit, dict(audit_sha256=job.settings['HRB_CI_AUDIT_SHA256'], high_critical=0),
            'AUDIT_DRIFT')
    for row in doc['jobs']:
        for i, step in enumerate(row['steps'], 1):
            log = job.ci / row['id'] / ('%02d.log' % i)
            need(not log.is_symlink() and file_sha(log) == step['log_sha256'], 'CI_LOG_DRIFT')
    return dict(jobs=doc['passed'], steps=doc['steps_passed'], failed=doc['steps_failed'],
                skipped=doc['skipped'], test_skips=doc['test_skips'],
                audit_sha256=audit['audit_sha256'], receipt_sha256=evidence['HRB_CI_RECEIPT_SHA256'],
                build_sha256=evidence['HRB_BUILD_SHA256'], workflow_sha256=PIN)


def check_public(report, sha):
    matches(report, {'pass': True, 'origin': ORIGIN, 'expectedSha': sha, 'deployedSha': sha,
                     'embeddedHead': sha, 'failures': []}, 'PUBLIC_RELEASE_MISMATCH')
    matches(report['httpStatus'], dict(version=200, health=200, readiness=200), 'PUBLIC_STATUS')
    required = ('publicAlive', 'publicHome', 'publicLogin', 'versionService', 'actualShaKnown',
                'releaseMatchesExpected', 'assetDigestKnown', 'postgres', 'releaseIdentity',
                'mapsServerDeferred', 'sameRelease', 'readiness', 'embeddedHeadMatchesExpected')
    matches(report['checks'], dict.fromkeys(required, True), 'PUBLIC_CHECK_INCOMPLETE')
    need(all(v is True for v in report['checks'].values()), 'PUBLIC_CHECK_FAILED')


class Release(r4.Launch):
    """Preserve R4 transaction ordering. The extra probes run inside its rollback window."""
    def stage(self):
        # No restart or move of active media. R4 checks effective cgroups before CI.
        try:
            rendered = self.component('resources', 'stage')
            matches(rendered, dict(slices=3, media_restarts=0), 'MEDIA_STAGE')
            if (self.state/'resources.json').exists():
                r4.run('systemctl', 'daemon-reload')
        except BaseException:
            self.component('resources', 'rollback')
            raise

    def probe(self):
        deadline = time.monotonic() + 5
        super().probe()
        origin = json.loads((self.state/'origin-probe.json').read_bytes())
        need(re.fullmatch(HEX, origin['certificate']), 'TLS_UNVERIFIED')
        remaining = deadline - time.monotonic()
        need(remaining > 0, 'PROBE_TIMEOUT')
        report = json.loads(r4.run('node', 'scripts/verify-public-release.mjs',
                                  '--origin', ORIGIN, '--expected-sha', self.sha,
                                  cwd=self.root, timeout=remaining))
        need(time.monotonic() <= deadline, 'PROBE_TIMEOUT')
        check_public(report, self.sha)
        checks = self.data.setdefault('live_probes', [])
        name = 'public-' + str(len(checks) + 1) + '.json'
        r4.save(self.state/name, report)
        checks.append(dict(routes=ROUTES, observed_at=report['observedAt'],
                           report_sha256=file_sha(self.state/name), certificate=origin['certificate'],
                           asset_sha256=origin['assetDigest'], parity_requests=origin['successful_requests']))
        self.mark('public-verified')

    def verify_daily(self):
        proof = self.component('live', 'verify')
        matches(proof, dict(status='SUCCEEDED', mode='AUTHORIZED_LOCAL', synthetic=False,
                            count=29, operations=841, guard_accepted=841, foreign_rejected=841,
                            scope='LOCAL_COMPUTATION', live_business_execution=True, external_calls=0,
                            day=dt.datetime.now(ZoneInfo('Asia/Riyadh')).date().isoformat(),
                            build=self.data['gate']['build'], build_sha256=self.data['build'],
                            workflow_sha256=self.data['workflow_sha256'], sha=self.sha), 'LIVE_DAILY_MISMATCH')
        need(type(proof['cycles']) is int and 1 <= proof['cycles'] <= 100 and
             type(proof['dispatched']) is bool and
             all(re.fullmatch(HEX,proof[k]) for k in ('evidence_sha256','operations_sha256')), 'DAILY_PROOF')
        self.data['daily'] = {k: proof[k] for k in ('day','count','operations','guard_accepted',
                               'foreign_rejected','cycles','dispatched','evidence_sha256','operations_sha256')}
        self.mark('daily-verified')

    def before_registration(self):
        r4.canonical(self.sha)
        probes = self.data.get('live_probes', [])
        need(len(probes) == 2 and probes[0]['certificate'] == probes[1]['certificate'],
             'DOUBLE_PROBE_REQUIRED')
        counts = self.data['migrations']
        need(all(type(counts[k]) is int and counts[k] >= 0 for k in ('executed', 'already_present_verified'))
             and counts['executed'] + counts['already_present_verified'] == 80, 'MIGRATIONS_INCOMPLETE')
        for key, name in [('schema_backup', 'schema.dump'), ('backup', 'pre-cutover.dump')]:
            need(file_sha(self.state/name) == self.data[key], 'BACKUP_DRIFT')
        need(self.data['ci_verified']['receipt_sha256'] == self.data['ci'] and
             self.data['ci_verified']['build_sha256'] == self.data['build'], 'SEALED_CI_DRIFT')
        need(self.data['n8n']['planned_operations'] == 841 and
             self.data['resources']['workers_checked'] >= 2, 'RUNTIME_UNVERIFIED')
        manifest = r4.trust(Path('/etc/hrb/acceptance/registry.json'))
        need(file_sha(manifest) == self.data['reviewed_digest'], 'REVIEW_CHANGED')
        self.verify_daily()
        r4.canonical(self.sha)
        need(file_sha(manifest) == self.data['reviewed_digest'], 'REVIEW_CHANGED')

    def component(self, tool, action):
        if (tool, action) == ('registry', 'apply'):
            self.before_registration()
        try:
            value = super().component(tool, action)
        except r4.sp.CalledProcessError as exc:
            raise ValueError((tool+'_'+action+'_FAILED').upper()) from exc
        if (tool, action) == ('resources', 'verify'):
            matches(value, dict(slices=3, media_restarts=0), 'MEDIA_UNVERIFIED')
            need(value['media_checked'] > 0 and value['workers_checked'] >= 2, 'WORKER_UNVERIFIED')
            self.data['resources'] = value
        if (tool, action) == ('n8n', 'gate'):
            matches(value, dict(agents=29, operations=841), 'N8N_GATE')
            need(re.fullmatch(HEX, value['build']), 'WORKER_BUILD')
            self.data['gate'] = {k: value[k] for k in ('build', 'day')}
        if (tool, action) == ('n8n', 'activate'):
            matches(value, dict(SCHEDULE, published=2, **self.data['gate']), 'SCHEDULE_DRIFT')
            # This proves scheduling only. verify_daily independently checks all receipts.
            self.data['workflow_sha256'] = json.loads(r4.run('bash', HERE/'n8n.sh','--dry-run'))['workflow_sha256']
            self.data['n8n'] = dict(timezone='Asia/Riyadh', planned_operations=value['operations'],
                                    **{k: value[k] for k in ('day', 'agents', 'hour', 'minute',
                                                           'max_days', 'schedules', 'published')})
        if (tool, action) == ('registry', 'check'):
            matches(value, dict(verified=106, expected=COUNTS, inserted=0), 'SIGNATURES_INCOMPLETE')
            self.data['reviewed_digest'] = value['digest']
        if (tool, action) == ('registry', 'apply'):
            matches(value, dict(verified=106, registered=73, expected=COUNTS,
                                digest=self.data['reviewed_digest']), 'REGISTRY_DRIFT')
            need(value['inserted'] in (0, 73), 'PARTIAL_REGISTRATION')
        return value


def source(sha, mode):
    for directory in (r4.ROOT, r4.REPO):
        r4.trust(directory, directory=True)
        top = r4.run('git', 'rev-parse', '--show-toplevel', cwd=directory)
        need(Path(top).resolve() == directory, 'WRONG_REPOSITORY')
    r4.canonical(sha, mode == 'ci')
    need(r4.run('git', 'rev-parse', '--is-shallow-repository') == 'false', 'SHALLOW_REPOSITORY')
    need(not r4.run('git', 'status', '--porcelain', '--untracked-files=all', cwd=r4.REPO),
         'DIRTY_HOST_REPOSITORY')
    r4.run('git', 'fsck', '--connectivity-only', '--no-dangling', sha, timeout=600)


def attach_cache(job, cache, package_build):
    need(cache is not None and cache.is_absolute() and re.fullmatch(HEX, package_build or ''),
         'INVALID_CACHE_ARGUMENTS')
    r4.trust(cache, directory=True)
    audit = r4.trust(cache/'audit.json')
    pin = file_sha(audit)
    need(pin == job.settings['HRB_CI_AUDIT_SHA256'], 'HOST_AUDIT_PIN')
    settings = dict(HRB_CI_PNPM_STORE=str(r4.trust(cache/'.pnpm-store', directory=True)),
                    HRB_CI_WHEELS=str(r4.trust(cache/'wheels', directory=True)),
                    HRB_CI_AUDIT_FILE=str(audit))
    job.settings.update(settings)
    job.env.update(settings)
    job.data['expected_build'] = package_build


def execute(job):
    allow_draft = job.mode == 'ci'
    job.stage()
    if not job.ci.exists():
        job.run_ci()
    else:
        job.isolate()
    job.data['ci_verified'] = check_ci(job)
    if 'expected_build' in job.data:
        need(job.data['ci_verified']['build_sha256'] == job.data['expected_build'], 'PACKAGE_BUILD_DRIFT')
    r4.canonical(job.sha, allow_draft)
    job.mark('ci-verified')
    if not allow_draft:
        job.deploy()
        need(job.data['registry']['registered'] == 73, 'MISSING_REGISTRATION')
    job.data.update(status='PASS', production_accepted=not allow_draft)
    job.mark('complete')


def reason(error):
    if isinstance(error, ValueError) and re.fullmatch('[A-Z0-9_]+', str(error)):
        return str(error)
    return type(error).__name__


def host(sha, mode, cache=None, package_build=None):
    need(os.geteuid() == 0 and socket.gethostname().split('.')[0].lower() == 'hrb705', 'HOST_ONLY')
    need(re.fullmatch('[a-f0-9]{40}', sha), 'EXPECTED_SHA')
    os.umask(0o077)
    os.environ.clear()
    os.environ.update(PATH='/usr/local/sbin:/usr/local/bin:/usr/lib/postgresql/16/bin:/usr/sbin:/usr/bin:/sbin:/bin',
                      HOME='/root', LC_ALL='C.UTF-8', GIT_NO_LAZY_FETCH='1', GIT_NO_REPLACE_OBJECTS='1',
                      GIT_TERMINAL_PROMPT='0', GIT_ALLOW_PROTOCOL='file', GIT_OPTIONAL_LOCKS='0')
    with open('/var/lock/hrb-autodeploy.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        r4.HOME.mkdir(mode=0o711, exist_ok=True)
        r4.trust(r4.HOME, directory=True)
        r4.HOME.chmod(0o711)
        receipt = r4.HOME / (LIVE if mode == 'apply' else 'HRB705-CI-' + sha + '.json')
        result = dict(version=5, status='PENDING', production_accepted=False, sha=sha, mode=mode)
        r4.save(receipt, result)
        job = None
        for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
            signal.signal(sig, lambda *_: sys.exit(130))
        try:
            source(sha, mode)
            plan = check_plan()
            job = Release(sha, mode)
            job.data.update(version=5, production_accepted=False, plan_sha256=plan['plan_sha256'],
                            transaction=job.state.name)
            result = job.data
            if cache is not None or package_build is not None:
                attach_cache(job, cache, package_build)
            execute(job)
        except BaseException as error:
            result.update(reason=reason(error), status='BLOCKED', production_accepted=False)
            if job is not None:
                try:
                    job.rollback()
                except BaseException as failure:
                    result['rollback_error'] = reason(failure)
        result['at'] = dt.datetime.now(dt.timezone.utc).isoformat()
        r4.save(receipt, result)
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--dry-run', action='store_true')
    action.add_argument('--ci', metavar='SHA')
    action.add_argument('--apply', metavar='SHA')
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--package-build')
    args = parser.parse_args()
    if args.ci is None and args.apply is None:
        return check_plan()
    return host(args.ci if args.ci is not None else args.apply, 'ci' if args.ci is not None else 'apply',
                args.cache, args.package_build)


if __name__ == '__main__':
    try:
        out = main()
    except Exception as exc:
        out = dict(status='BLOCKED', production_accepted=False, reason=reason(exc))
    print(json.dumps(out, sort_keys=True))
    sys.exit(0 if out['status'] in ('PASS', 'DRY_RUN') else 1)
