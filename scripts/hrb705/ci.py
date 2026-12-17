"""Offline CI for trusted HRB sources. Never run unreviewed code on the host."""
import argparse
from contextlib import contextmanager, nullcontext
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import signal
import socket
import subprocess as sp
import sys
import tarfile
import tempfile
import threading
import time

import yaml

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    sys.modules.setdefault('ci', sys.modules[__name__])

ROOT = Path(__file__).resolve().parents[2]
YAML = '.github/workflows/hrb-canonical-ci.yml'
PIN = '805e82b65954c79cf9ba45e0d3086cd3786c8ea88c4aa58777084d6a9c9262c6'
JOBS = ('workflow-definitions', 'platform-identity', 'postgresql-contract', 'quality', 'asset-inventory')
BROKER = 'nats-server: v2.10.24'


def require(ok, why):
    if not ok:
        raise ValueError(why)


def digest(path):
    h = sha256()
    with path.open('rb') as src:
        for part in iter(lambda: src.read(1024 * 1024), b''):
            h.update(part)
    return h.hexdigest()


def tree_hash(root):
    require(root.is_dir() and not root.is_symlink(), 'missing tree')
    h = sha256()
    for name in sorted(p.relative_to(root).as_posix() for p in root.rglob('*')):
        p = root / name
        require(not p.is_symlink() and (p.is_dir() or p.is_file()), 'unsafe tree')
        if p.is_file():
            h.update(name.encode() + b'\0' + digest(p).encode() + b'\n')
    return h.hexdigest()


def jobs(root):
    raw = (root / YAML).read_bytes()
    require(sha256(raw).hexdigest() == PIN, 'review changed workflow before updating CI pin')
    result = yaml.load(raw, Loader=yaml.BaseLoader)['jobs']
    require(tuple(result) == JOBS, 'invalid job set')
    return result


# Preserve the complete Git object store, but never materialize the historical host
# link, physical databases, backup copies, or previously generated build outputs.
LINK = '.hrb-links/frontend-original'
TARGET = '/opt/hrb-manus-export-20260726T221551Z'
LINK_SHA = '4fdac9dee01e0e3970ac8da90ca9ced71eec2d50'
HISTORICAL_RELEASE = 'releases/20260729_053511'
HISTORICAL_SHA = '41200b45fcb7980c870291641c3cd4d25345a4b3'
EXCLUDED = (
    LINK, HISTORICAL_RELEASE, 'dist', 'artifacts', 'data/postgres', 'hrb-control-security-backups',
    'hrb-repository-archives', 'hrb-backend.zip', 'hrb-frontend-deploy.zip',
    'hrb-merge-source.tar.gz', 'hrb-source-bound-v1.tgz', 'hrb-stack-backup-20260707.tar.gz',
    'hrb.tar.gz', 'hrb_p0.tar.gz',
    'docker-compose.yml.bak-caddy-ports-20260726T210111Z',
    'docker-compose.yml.bak-clean-depends-20260726T203256Z',
    'docker-compose.yml.bak-missing-builds-20260726T202855Z',
    'docker-compose.yml.bak-openbao-health-20260726T210438Z',
    'docker-compose.yml.bak-openbao-health-20260726T214211Z',
    'docker-compose.yml.bak-openbao-health-20260726T214305Z',
    'docker-compose.yml.bak-openbao-health-gate-20260726T211102Z',
    'docker-compose.yml.bak-remove-arrow-20260726T202540Z',
    'docker-compose.yml.bak-stabilize-openbao-nats-20260726T211346Z',
)


def excluded(name):
    return name in EXCLUDED or name.startswith(tuple(p + '/' for p in EXCLUDED))


def git_bytes(root, *args, data=None):
    return sp.check_output(['git', '-c', 'core.hooksPath=/dev/null', *args],
                           cwd=root, input=data, timeout=300, stderr=sp.PIPE)


def checked_tree(root, sha):
    require(re.fullmatch('[a-f0-9]{40}', sha), 'invalid Git revision')
    skip = []
    for entry in git_bytes(root, 'ls-tree', '-rz', sha).split(b'\0')[:-1]:
        metadata, name = entry.split(b'\t', 1)
        mode, kind, oid = metadata.split()
        rel = name.decode()
        if rel == HISTORICAL_RELEASE:
            require(mode == b'160000' and kind == b'commit' and oid.decode() == HISTORICAL_SHA,
                    'historical release drift')
        elif rel == LINK:
            require(mode == b'120000' and oid.decode() == LINK_SHA, 'legacy link drift')
        else:
            require(kind == b'blob' and mode in (b'100644', b'100755'), 'unsafe Git entry')
        if excluded(rel):
            skip.append(name + b'\0')
    return b''.join(skip)


def sparse_checkout(path, sha):
    """Populate only a new clone/worktree made with --no-checkout. No ref changes."""
    root = Path(path).resolve(strict=True)
    meta = root/'.git'
    require(set(root.iterdir()) == {meta} and not meta.is_symlink() and
            (meta.is_dir() or meta.is_file()), 'fresh checkout required')
    require(Path(os.fsdecode(git_bytes(root, 'rev-parse', '--show-toplevel').strip())) == root
            and git_bytes(root, 'rev-parse', 'HEAD').decode().strip() == sha,
            'checkout HEAD mismatch')
    require(not git_bytes(root, 'ls-files', '-z'), 'nonempty index')
    skip = checked_tree(root, sha)
    meta.chmod(0o700 if meta.is_dir() else 0o600)
    git_bytes(root, 'read-tree', sha)
    if skip:
        git_bytes(root, 'update-index', '--skip-worktree', '-z', '--stdin', data=skip)
    git_bytes(root, 'checkout-index', '-a')
    require(not any(os.path.lexists(root/p) for p in EXCLUDED) and
            not git_bytes(root, 'status', '--porcelain', '--untracked-files=all'),
            'unexpected checkout contents')


def make_archive(root, sha, archive):
    checked_tree(root, sha)
    git_bytes(root, 'archive', '--format=tar', '--output=' + str(archive), sha, '--', '.',
              *(':(exclude,literal)' + p for p in EXCLUDED))


def unpack(tar, source):
    selected, seen = [], set()
    for m in tar.getmembers():
        path = Path(m.name)
        require(not path.is_absolute() and '..' not in path.parts and '.git' not in path.parts
                and path.as_posix() == m.name and m.name not in seen, 'unsafe archive path')
        seen.add(m.name)
        if m.name == LINK:
            require(m.issym() and m.linkname == TARGET, 'legacy link drift')
            continue
        require(m.isdir() or m.isfile(), 'unsafe archive member')
        if not excluded(m.name):
            selected.append(m)
    tar.extractall(source, members=selected, filter='data')


def snapshot(args, tmp):
    source = tmp / 'src'
    if args.partial_sha is not None:
        # Explicit diagnostic mode. A user-supplied SHA must never grant release status.
        require(re.fullmatch('[a-f0-9]{40}', args.partial_sha), 'invalid partial sha')
        def ignore(folder, names):
            ignored = shutil.ignore_patterns('.git', 'node_modules', 'dist', '__pycache__',
                                              '.env', '.env.*', 'artifacts', '*.pyc')(folder, names)
            for name in names:
                item = Path(folder)/name
                rel = item.relative_to(ROOT).as_posix()
                if rel == LINK:
                    require(item.is_symlink() and os.readlink(item) == TARGET, 'legacy link drift')
                if excluded(rel):
                    ignored.add(name)
            return ignored
        shutil.copytree(ROOT, source, symlinks=True, ignore=ignore)
        return source, args.partial_sha, 'partial'
    archive = tmp / 'src.tar'
    if args.archive:
        shutil.copyfile(args.archive, archive)
        require(digest(archive) == args.archive_sha256, 'archive pin mismatch')
    else:
        def git(*cmd):
            return sp.check_output(['git', *cmd], cwd=ROOT, text=True).strip()
        require(Path(git('rev-parse', '--show-toplevel')).resolve() == ROOT, 'wrong git root')
        require(not git('status', '--porcelain'), 'unclean worktree')
        head = git('rev-parse', 'HEAD')
        make_archive(ROOT, head, archive)
    with tarfile.open(archive, 'r:*') as tar:
        sha = tar.pax_headers.get('comment', '').strip()
        require(re.fullmatch('[a-f0-9]{40}', sha), 'missing Git archive commit')
        require(args.archive or sha == head, 'git archive mismatch')
        unpack(tar, source)
    for tool in ['scripts/hrb705/ci.py', 'scripts/hrb705/audit.py', 'scripts/hrb-local-ci-runner.sh']:
        require(digest(source / tool) == digest(ROOT / tool), 'runner/commit mismatch')
    return source, sha, 'archive' if args.archive else 'git'


def private_store(path, target):
    origin = Path(path).resolve(strict=True)
    # The preloaded cache may be owned by root. Never modify shared files or modes.
    shutil.copytree(origin, target, symlinks=True)
    target.chmod(0o700)
    for item in target.rglob('*'):
        require(not item.is_symlink() and (item.is_dir() or item.is_file()), 'unsafe pnpm store')
        mode = stat.S_IMODE(item.stat().st_mode)
        item.chmod((mode & 0o100) | (0o700 if item.is_dir() else 0o600))


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return str(s.getsockname()[1])


@contextmanager
def postgres(tmp, env, log):
    """No existing server, inherited database URL, sudo or fixed database port."""
    data = tmp / 'pg'
    def run(*cmd, **kw):
        sp.run(cmd, env=env, cwd=tmp, check=True, stdout=log, stderr=log, timeout=90, **kw)
    version = sp.check_output(['initdb', '--version'], env=env, text=True)
    require('PostgreSQL) 16.' in version, 'PG16 required')
    run('initdb', '-A', 'scram-sha-256', '--pwfile=/dev/stdin', '-E', 'UTF8',
        '--locale=C.UTF-8', '-U', 'hrb', '-D', data, input=(env['PGPASSWORD']+'\n').encode())
    opts = "-p " + env['PGPORT'] + " -c listen_addresses=127.0.0.1 -c unix_socket_directories=''"
    try:
        run('pg_ctl', '-D', data, '-l', tmp/'server.log', '-o', opts, '-w', 'start')
        live = sp.check_output(['psql', '-XAtc', 'SHOW data_directory'], env=env, text=True).strip()
        require(live == str(data), 'wrong database cluster')
        run('createdb', 'hrb_test')
        yield
    finally:
        if (data / 'postmaster.pid').is_file():
            run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop')


def advisory(raw, pin, lock, request, now):
    require(sha256(raw).hexdigest() == pin, 'audit digest mismatch')
    obj = json.loads(raw)
    require(obj['pnpm_lock_sha256'] == digest(lock) and
            obj['request_sha256'] == sha256(request).hexdigest(), 'audit input mismatch')
    require(0 <= now - obj['observed_unix'] <= 86400, 'stale audit')
    report = obj['report']
    counts = report['metadata']['vulnerabilities']
    require(isinstance(report['advisories'], dict) and
            all(type(counts[k]) is int and counts[k] >= 0
                for k in ('low', 'moderate', 'high', 'critical')), 'bad audit report')
    for issue in report['advisories'].values():
        severity = issue.get('severity') if isinstance(issue, dict) else None
        require(severity in ('info', 'low', 'moderate', 'high', 'critical'), 'bad severity')
        require(severity not in ('high','critical') or counts[severity] > 0, 'bad severity counts')
    return report


@contextmanager
def local_audit(repo, env, record):
    """Serve the pinned response only to pnpm's identical production dependency tree."""
    class Registry(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            try:
                require(self.path == '/-/npm/v1/security/audits', 'unexpected endpoint')
                size = int(self.headers['Content-Length'])
                require(0 < size < 32*1024*1024, 'invalid audit query')
                request = self.rfile.read(size)
                record['audit_request_sha256'] = sha256(request).hexdigest()
                require(os.getenv('HRB_CI_AUDIT_FILE'), 'missing pinned audit')
                pin = os.environ['HRB_CI_AUDIT_SHA256']
                import audit
                inventory = repo / audit.RECORD.relative_to(audit.ROOT)
                details, production = audit.check_record(repo, inventory)
                raw = Path(os.environ['HRB_CI_AUDIT_FILE']).read_bytes()
                _, report = audit.validate_packet(repo, details, production, request, raw, pin)
                record['inventory_sha256'] = digest(inventory)
                record['audit_sha256'] = pin
                counts = report['metadata']['vulnerabilities']
                record['high_critical'] = counts['high'] + counts['critical']
                data = json.dumps(report).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except (ValueError, TypeError, KeyError, OSError, yaml.YAMLError) as error:
                record['audit_error'] = str(error)
                self.send_error(503, 'Offline advisory unavailable')

    with HTTPServer(('127.0.0.1', 0), Registry) as server:
        env['npm_config_registry'] = 'http://127.0.0.1:%d/' % server.server_port
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield
        finally:
            server.shutdown()
            thread.join()


def translate(body, partial=False):
    # Change infrastructure bindings only. Keep tests, verifiers and shell flags.
    body = (body.replace('hrb_ci', '${PGPASSWORD}').replace('5432', '${PGPORT}')
            .replace('/tmp/hrb-ci-backup.', '"$RUNNER_TEMP"/hrb-ci-backup.')
            .replace('pnpm install --frozen-lockfile', 'pnpm install --offline --frozen-lockfile'))
    if 'docker run' in body:
        start = body.index('docker run')
        end = body.index('trap cleanup EXIT')
        body = body[:start] + """nats-server -a 127.0.0.1 -p "$BROKER_PORT" -js \
          --store_dir "$RUNNER_TEMP/js" --user hrb --pass "$PGPASSWORD" > "$RUNNER_TEMP/nats.log" 2>&1 &
pid=$!
cleanup() { kill "$pid" 2>/dev/null || :; wait "$pid" || :; }
sleep 0.3
kill -0 "$pid"
""" + body[end:]
        body = body.replace('127.0.0.1:4222', '127.0.0.1:$BROKER_PORT')
    if partial and os.getenv('HRB_CI_GUARD_PYTHON'):
        body = body.replace('python3 -m pip install psycopg2-binary==2.9.10',
                            '''"$GUARD_PYTHON" -c 'import psycopg2; assert psycopg2.__version__.split()[0]=="2.9.10"' ''')
        body = body.replace('python3 integrations/n8n/scripts/test-operation-guard.py',
                            '"$GUARD_PYTHON" integrations/n8n/scripts/test-operation-guard.py')
    return body


def metrics(text):
    plain = re.sub(r'\x1b\[[0-9;]*m', '', text)
    def total(pattern):
        return sum(map(int, re.findall(pattern, plain, re.M)))
    return {
        'node_pass': total(r'^[#ℹ] pass (\d+)'),
        'python_tests': total(r'^Ran (\d+) tests? in '),
        'skips': total(r'^[#ℹ] (?:skipped|cancelled|todo) (\d+)') +
                 total(r'^OK .*skipped=(\d+)') +
                 total(r'^\s*Tests\s+.*?(\d+) (?:skipped|todo)\b')
    }


def shell(body, env, repo, log, timeout, pipefail):
    cmd = ['bash', '--noprofile', '--norc', '-e']
    if pipefail:
        cmd.extend(['-o', 'pipefail'])
    with log.open('wb') as stream, sp.Popen([*cmd, '-c', body], cwd=repo, env=env,
            stdout=stream, stderr=sp.STDOUT, start_new_session=True) as child:
        try:
            return child.wait(timeout=max(0, timeout))
        except BaseException as error:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGKILL)
            child.wait()
            if isinstance(error, sp.TimeoutExpired):
                return 124
            raise


def broker_blocker(record, env, partial):
    """A missing or incompatible broker blocks only its own command group."""
    try:
        version = sp.check_output(['nats-server', '-v'], env=env, timeout=10,
                                  stderr=sp.DEVNULL, text=True).strip()
    except (OSError, sp.SubprocessError, UnicodeError):
        return 'NATS_UNAVAILABLE'
    if not re.fullmatch(r'nats-server: v[0-9]+\.[0-9]+\.[0-9]+', version):
        return 'NATS_VERSION_UNRECOGNIZED'
    record['broker'] = version
    if not partial and version != BROKER:
        return 'NATS_VERSION_REQUIRED'
    return None


def job_run(record, job, source, dest, tmp, receipt, dry):
    name = record['id']
    repo = tmp/'work'
    partial = receipt['scope'] == 'partial'
    steps = record['steps']
    env = dict(PATH=os.environ['PATH'], HOME=str(tmp/'home'), TMPDIR=str(tmp), CI='true',
               LANG='C.UTF-8', GITHUB_WORKSPACE=str(repo), GITHUB_SHA=receipt['sha'],
               GITHUB_RUN_ID=receipt['run_id'], GITHUB_RUN_ATTEMPT='1', RUNNER_TEMP=str(tmp),
               PYTHONDONTWRITEBYTECODE='1', PIP_NO_INDEX='1', PIP_CONFIG_FILE='/dev/null',
               PIP_DISABLE_PIP_VERSION_CHECK='1', COREPACK_ENABLE_NETWORK='0',
               npm_config_registry='http://127.0.0.1:1/', npm_config_fetch_retries='0',
               npm_config_manage_package_manager_versions='false', NO_COLOR='1',
               PGHOST='127.0.0.1', PGPORT='5432' if dry else free_port(), PGPASSWORD=secrets.token_hex(20),
               PGUSER='hrb', PGDATABASE='postgres', BROKER_PORT='4222' if dry else free_port())
    if partial:
        env['GUARD_PYTHON'] = os.getenv('HRB_CI_GUARD_PYTHON', '')
        env['PYTHONPATH'] = os.getenv('HRB_CI_PYTHONPATH', '')
    if name == 'quality' and not dry and os.getenv('HRB_CI_WHEELS'):
        env['PIP_FIND_LINKS'] = str(Path(os.environ['HRB_CI_WHEELS']).resolve(strict=True))
    def expand(values):
        return {k:v.replace('5432',env['PGPORT']).replace('hrb_ci',env['PGPASSWORD'])
                for k,v in values.items()}
    env.update(expand(job.get('env', {})))
    end = time.monotonic() + int(job['timeout-minutes']) * 60
    services = nullcontext()
    if not dry:
        shutil.copytree(source, repo)
        for dirname in ['artifacts','dist']:
            if (repo/dirname).exists():
                shutil.rmtree(repo/dirname)
        (repo/'artifacts').mkdir()
        (tmp/'home').mkdir()
        require(sp.check_output(['node', '-v'], env=env, text=True).startswith('v24.'), 'Node 24 required')
        if name in ('quality','asset-inventory'):
            require(sp.check_output(['pnpm','--version'], env=env, cwd=repo, text=True).strip()=='10.4.1',
                    'pnpm 10.4.1 required')
        if name == 'quality':
            if os.getenv('HRB_CI_PNPM_STORE'):
                private_store(os.environ['HRB_CI_PNPM_STORE'], tmp/'store')
                env['npm_config_store_dir'] = str(tmp/'store')
            require(sys.version_info[:2] == (3,12), 'Python 3.12 required')
            sp.run([sys.executable, '-m', 'venv', tmp/'venv'], env=env, check=True)
            env['PATH'] = str(tmp/'venv/bin')+os.pathsep+env['PATH']
    with (dest/'service.log').open('wb') as log:
        if name == 'quality' and not dry:
            services = postgres(tmp, env, log)
        with services:
            for step in job['steps']:
                if 'run' not in step:
                    if step['uses'] == 'actions/upload-artifact@v6' and not dry:
                        for rel in step['with']['path'].splitlines():
                            p = repo/rel
                            if not p.is_file():
                                record['artifacts'][rel] = None
                                continue
                            require(not p.is_symlink() and p.resolve().is_relative_to(repo), 'unsafe evidence')
                            (dest/rel).parent.mkdir(exist_ok=True, parents=True)
                            shutil.copyfile(p,dest/rel)
                            record['artifacts'][rel] = digest(dest/rel)
                    continue
                original = step['run']
                body = translate(original, partial)
                row = {'name':step.get('name', original.splitlines()[0]),
                       'source_sha256':sha256(original.encode()).hexdigest(),
                       'local_sha256':sha256(body.encode()).hexdigest()}
                steps.append(row)
                if dry:
                    row['syntax'] = sp.run(['bash','-n','-c',body]).returncode
                    require(row['syntax'] == 0, 'invalid shell')
                    continue
                step_env = dict(env, **expand(step.get('env', {})))
                if 'python3 -m pip install psycopg2' in original and partial and env['GUARD_PYTHON']:
                    row['partial_guard'] = 'preinstalled psycopg2 2.9.10'
                logpath = dest/('%02d.log'%len(steps))
                if 'docker run' in original:
                    reason = broker_blocker(record, step_env, partial)
                    if reason:
                        logpath.write_text(f'{reason} (required {BROKER})\n')
                        row.update(blocked=reason, log_sha256=digest(logpath))
                        continue
                audit = 'pnpm audit' in original
                with local_audit(repo, step_env, row) if audit else nullcontext():
                    code = shell(body, step_env, repo, logpath, end-time.monotonic(), step.get('shell')=='bash')
                text = logpath.read_text(errors='replace').replace(env['PGPASSWORD'],'<redacted>')
                logpath.write_text(text)
                row.update(metrics(text), exit=code, log_sha256=digest(logpath))
                row['ok'] = (code == row['skips'] == 0 and (not audit or
                             (row.get('high_critical') == 0 and 'audit_sha256' in row)))
            if not dry and name == 'quality' and all(s.get('ok') is True for s in steps):
                require((repo/'dist/index.js').is_file(), 'missing build entrypoint')
                record['dist_sha256'] = tree_hash(repo/'dist')
                shutil.copytree(repo/'dist', dest/'dist')
    record['status'] = 'DRY_RUN' if dry else ('PASS' if all(s.get('ok') is True for s in steps)
                                              and all(record['artifacts'].values()) else 'FAIL')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--run', action='store_true')
    ap.add_argument('--output', type=Path, required=True)
    src = ap.add_mutually_exclusive_group()
    src.add_argument('--partial-sha')
    src.add_argument('--archive', type=Path)
    ap.add_argument('--archive-sha256')
    args = ap.parse_args()
    def terminate(signum, _frame):
        raise SystemExit(128 + signum)
    signal.signal(signal.SIGTERM, terminate)
    os.umask(0o077)
    require(args.dry_run or os.geteuid()!=0, 'run CI under a non-root unprivileged account')
    out = args.output.resolve()
    require(args.output.is_absolute() and not out.is_relative_to(ROOT), 'use absolute output outside source')
    with tempfile.TemporaryDirectory(prefix='hrb-ci-src-') as folder:
        source, sha, scope = snapshot(args, Path(folder))
        config = jobs(source)
        receipt = dict(sha=sha, scope=scope, workflow_sha256=PIN, source_sha256=tree_hash(source),
                       run_id=str(time.time_ns()), jobs=[], hosted=False, status='FAIL')
        out.mkdir(mode=0o700)
        for name, job in config.items():
            dest = out/name
            dest.mkdir()
            record = {'id':name, 'status':'FAIL', 'artifacts':{}, 'steps':[],
                      'expected':sum('run' in s for s in job['steps'])}
            receipt['jobs'].append(record)
            try:
                with tempfile.TemporaryDirectory(prefix='hrb-ci-') as tmp:
                    job_run(record, job, source, dest, Path(tmp), receipt, args.dry_run)
            except (OSError, sp.SubprocessError, ValueError) as error:
                record['error'] = str(error)
            print(name, record['status'], flush=True)
        rows = receipt['jobs']
        all_steps = [s for job in rows for s in job['steps']]
        receipt.update(steps_passed=sum(s.get('ok') is True for s in all_steps),
                       steps_failed=sum(s.get('ok') is False for s in all_steps),
                       steps_blocked=sum('blocked' in s for s in all_steps),
                       passed=sum(r['status']=='PASS' for r in rows),
                       failed=sum(r['status']=='FAIL' for r in rows),
                       skipped=sum(r['expected'] for r in rows) -
                               sum(('syntax' if args.dry_run else 'exit') in s for s in all_steps),
                       test_skips=sum(s.get('skips',0) for r in rows for s in r['steps']))
        if not receipt['failed'] and not receipt['skipped'] and not receipt['test_skips']:
            if args.dry_run:
                receipt['status'] = 'DRY_RUN'
            elif scope != 'partial' and receipt['passed'] == 5:
                build = out/'quality/dist'
                require(tree_hash(build) == rows[3]['dist_sha256'], 'dist drift')
                build.rename(out/'dist')
                receipt['dist_sha256'] = rows[3]['dist_sha256']
                receipt['status'] = 'PASS'
        (out/'receipt.json').write_text(json.dumps(receipt, indent=2)+'\n')
        print(receipt['status'], digest(out/'receipt.json'))
        return int(receipt['status']=='FAIL')


if __name__ == '__main__':
    raise SystemExit(main())
