"""Collect lock-matched npm tarballs or validate and stage HRB705 R5 offline CI inputs.

Use a non-root user in an isolated network namespace with loopback enabled.
All supplied hashes must come from a trusted independent source. The seed
directory is a subset of npm content-v2, never a release-ready pnpm store.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ci

PINS = {
    'package.json': 'a3310821cdf80a6dbedfb4eaa078af0ca4ba50ab8cbd49f4f493268778720a12',
    'pnpm-lock.yaml': '141ab36fdb4c9be207fbacbf6e40a55b20375a555db813acbd2ff32f2928a4b4',
    'pnpm-workspace.yaml': 'b53ad811e88a5386e28666a4a9dd2bfa82965aa94cf50a970dde8322c3c0f0da',
    '.npmrc': '4119065cdc9a340c89aea007e7a2152caf8b2cee6df48ffb30bdf8ac9e4cc9aa',
    'patches/wouter@3.7.1.patch': '4e16e6ff3fde7d6c1024d3e0c8605dc9eb6afb690d0d49958c2f449091813072',
    'hrb/bridges/nats/requirements.txt': 'b367f282be3e7ecbd628d924f2d925251034f353de7dab381c360e6e2a3407ec',
}
REQUEST = '5a9bb61c6839a2b739bab0081c720719b3249c5857df075c7b4a3ba374e5d4e6'


def regular(root, rel, *, optional=False):
    """Reject symlinks in all components below the designated root."""
    path = root
    ci.require(not root.is_symlink() and root.is_dir(), 'invalid input directory')
    ci.require(not Path(rel).is_absolute() and '..' not in Path(rel).parts, 'unsafe input path')
    for part in Path(rel).parts:
        path = path / part
        ci.require(not path.is_symlink(), 'symlink in input')
        if optional and not path.exists():
            return None
        if path != root / rel:
            ci.require(path.is_dir(), 'invalid input directory')
    ci.require(path.is_file(), 'missing input: ' + str(rel))
    return path


def project(repo, work):
    for rel, pin in PINS.items():
        data = regular(repo, rel).read_bytes()
        ci.require(hashlib.sha256(data).hexdigest() == pin, 'dependency input drift: ' + rel)
        (work / rel).parent.mkdir(parents=True, exist_ok=True)
        (work / rel).write_bytes(data)


def collect(content, packages, out):
    found, missing, total = [], [], 0
    ci.require(content.is_dir() and not content.is_symlink(), 'invalid content-v2 root')
    for name, pkg in sorted(packages.items()):
        algo, data = pkg['resolution']['integrity'].split('-', 1)
        expected = base64.b64decode(data, validate=True)
        ci.require(algo == 'sha512' and len(expected) == 64, 'unsupported integrity')
        key = expected.hex()
        rel = Path(algo, key[:2], key[2:4], key[4:])
        if not (content / rel).exists():
            missing.append(name)
            continue
        src = regular(content, rel)
        dst = out / 'content-v2' / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        with src.open('rb') as stream, dst.open('wb') as sink:
            shutil.copyfileobj(stream, sink)
        with dst.open('rb') as stream:
            ci.require(hashlib.file_digest(stream, algo).digest() == expected, 'SRI mismatch: ' + name)
        total += dst.stat().st_size
        found.append(name)
    return dict(format='npm-content-v2', lock_sha256=PINS['pnpm-lock.yaml'],
                locked_packages=len(packages), sri_verified=len(found), compressed_bytes=total,
                unavailable=len(missing), available_packages=found, missing_packages=missing,
                pnpm_install_verified=False, audit_verified=False, allow_release=False)


def sri_key(integrity):
    ci.require(isinstance(integrity, str) and integrity.startswith('sha512-'), 'unsupported integrity')
    raw = base64.b64decode(integrity[7:], validate=True)
    ci.require(len(raw) == 64, 'invalid integrity')
    return raw.hex()


def inventory(repo, store):
    """Read only lock-addressed pnpm v10 entries. The indexes are not tarball attestations."""
    raw = regular(repo, 'pnpm-lock.yaml').read_bytes()
    pin = hashlib.sha256(raw).hexdigest()
    ci.require(pin == PINS['pnpm-lock.yaml'], 'lock drift')
    packages = yaml.safe_load(raw)['packages']
    missing, verified = [], {}
    for name, pkg in sorted(packages.items()):
        key = sri_key(pkg['resolution']['integrity'])
        filename = key[2:64] + '-' + name.replace('/', '+') + '.json'
        path = regular(store, Path('v10', 'index', key[:2], filename), optional=True)
        if path is None:
            missing.append(name)
            continue
        entry = json.loads(path.read_bytes())
        ci.require(entry['name'] + '@' + entry['version'] == name, 'index identity mismatch: ' + name)
        files = entry['files']
        ci.require(isinstance(files, dict) and 'package.json' in files, 'invalid index: ' + name)
        for rel, info in files.items():
            ci.require(not Path(rel).is_absolute() and '..' not in Path(rel).parts, 'unsafe file path')
            digest = sri_key(info['integrity'])
            filekey = digest + ('-exec' if info['mode'] & 0o111 else '')
            if filekey not in verified:
                blob = regular(store, Path('v10', 'files', filekey[:2], filekey[2:]))
                with blob.open('rb') as src:
                    ci.require(hashlib.file_digest(src, 'sha512').hexdigest() == digest,
                               'content digest mismatch: ' + name)
                    verified[filekey] = os.fstat(src.fileno()).st_size
            ci.require(verified[filekey] == info['size'], 'content size mismatch: ' + name)
    return dict(format='pnpm-v10', lock_sha256=pin, locked_packages=len(packages),
                checked_indexes=len(packages) - len(missing), verified_unique_files=len(verified),
                missing_packages=missing, missing_indexes=len(missing), pnpm_install_verified=False,
                audit_verified=False, allow_release=False)


def pinned_copy(source, target, pin):
    ci.require(ci.tree_hash(source) == pin, 'offline tree pin mismatch')
    shutil.copytree(source, target, symlinks=True)
    ci.require(ci.tree_hash(target) == pin, 'offline tree changed while copying')


def copy_advisory(source, pin, out):
    data = regular(source.parent, source.name).read_bytes()
    ci.require(hashlib.sha256(data).hexdigest() == pin, 'audit digest mismatch')
    obj = json.loads(data)
    ci.require(obj['pnpm_lock_sha256'] == PINS['pnpm-lock.yaml'] and
               obj['request_sha256'] == REQUEST, 'audit input mismatch')
    ci.require(0 <= time.time() - obj['observed_unix'] <= 86400, 'stale audit')
    (out / 'audit.json').write_bytes(data)
    (out / 'audit.sha256').write_text(pin + '\n')


def verify_inputs(work, tmp, out, audit_pin):
    """Probe a disposable copy. Never authorize release or edit the staged cache."""
    ci.require(sys.version_info[:2] == (3, 12), 'Python 3.12 required')
    ci.require((out / '.pnpm-store/v10').is_dir(), 'pnpm v10 store required')
    ci.private_store(out / '.pnpm-store', tmp / 'test-store')
    (tmp / 'home').mkdir()
    env = dict(PATH=os.environ['PATH'], HOME=str(tmp / 'home'), TMPDIR=str(tmp),
               LANG='C.UTF-8', CI='true', COREPACK_ENABLE_NETWORK='0',
               npm_config_registry='http://127.0.0.1:1/', npm_config_fetch_retries='0',
               npm_config_store_dir=str(tmp / 'test-store'), npm_config_manage_package_manager_versions='false',
               PIP_NO_INDEX='1', PIP_CONFIG_FILE='/dev/null', PIP_DISABLE_PIP_VERSION_CHECK='1')

    def run(*cmd):
        return subprocess.check_output(cmd, cwd=work, env=env, text=True, timeout=900).strip()

    ci.require(run('node', '-v').startswith('v24.'), 'Node 24 required')
    ci.require(run('pnpm', '--version') == '10.4.1', 'pnpm 10.4.1 required')
    run(sys.executable, '-I', '-m', 'pip', 'install', '--dry-run', '--ignore-installed', '--no-index',
        '--only-binary=:all:', '--find-links=' + str(out / 'wheels'), 'psycopg2-binary==2.9.10',
        '-r', 'hrb/bridges/nats/requirements.txt')
    run('pnpm', 'fetch', '--offline', '--ignore-scripts', '--frozen-lockfile')
    run('pnpm', 'install', '--offline', '--frozen-lockfile', '--ignore-scripts', '--package-import-method=copy')
    ci.require(ci.digest(work / 'pnpm-lock.yaml') == PINS['pnpm-lock.yaml'], 'lock drift')
    for rel in (ci.YAML, 'docs/operations/evidence/hrb705/DEPS-R5.json'):
        source = regular(ci.ROOT,rel)
        (work/rel).parent.mkdir(exist_ok=True,parents=True)
        (work/rel).write_bytes(source.read_bytes())
    record = {}
    keys = ['HRB_CI_AUDIT_FILE', 'HRB_CI_AUDIT_SHA256']
    saved = {k: os.environ.get(k) for k in keys}
    try:
        os.environ.update(HRB_CI_AUDIT_FILE=str(out / 'audit.json'), HRB_CI_AUDIT_SHA256=audit_pin)
        with ci.local_audit(work, env, record):
            run('pnpm', 'audit', '--prod', '--audit-level=high', '--json')
    finally:
        for key, old in saved.items():
            if old is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = old
    ci.require(record.get('audit_sha256') == audit_pin and record.get('high_critical') == 0
               and record.get('audit_request_sha256') == REQUEST and 'audit_error' not in record,
               'production audit rejected')
    return record


def prepare(args):
    dest = args.output.absolute()
    ci.require(not os.path.lexists(dest), 'output already exists')
    if args.mode == 'stage':
        ci.require(os.geteuid() != 0, 'use a non-root account')
        for path in [args.store, args.wheels]:
            ci.require(not dest.resolve().is_relative_to(path.resolve()), 'output inside input tree')
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix='.hrb-cache-') as name:
        tmp = Path(name)
        work, out = tmp / 'project', tmp / 'output'
        out.mkdir()
        project(args.repo, work)
        if args.mode == 'seed':
            lock = yaml.safe_load((work / 'pnpm-lock.yaml').read_bytes())
            report = collect(args.content, lock['packages'], out)
            (out / 'cache-coverage.json').write_text(json.dumps(report, indent=2) + '\n')
        else:
            copy_advisory(args.audit, args.audit_sha256, out)
            pinned_copy(args.store, out / '.pnpm-store', args.store_sha256)
            pinned_copy(args.wheels, out / 'wheels', args.wheels_sha256)
            record = verify_inputs(work, tmp, out, args.audit_sha256)
            report = dict(status='CACHE_VERIFIED', lock_sha256=PINS['pnpm-lock.yaml'],
                          pnpm_store_sha256=args.store_sha256, wheels_sha256=args.wheels_sha256,
                          audit=record, allow_release=False)
            (out / 'cache-receipt.json').write_text(json.dumps(report, indent=2) + '\n')
        ci.require(not os.path.lexists(dest), 'output already exists')
        out.rename(dest)
        return {k: v for k, v in report.items() if not isinstance(v, list)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode', required=True)
    scan = modes.add_parser('inventory', help='read lock-addressed pnpm v10 indexes and check file digests')
    scan.add_argument('--repo', type=Path, required=True)
    scan.add_argument('--store', type=Path, required=True)
    seed = modes.add_parser('seed', help='export SRI-verified npm cache entries')
    stage = modes.add_parser('stage', help='test a full store, wheels and audit before staging')
    for sub in (seed, stage):
        sub.add_argument('--repo', type=Path, required=True)
        sub.add_argument('--output', type=Path, required=True)
    seed.add_argument('--content', type=Path, required=True, help='npm _cacache/content-v2 directory')
    for kind in ['store', 'wheels', 'audit']:
        stage.add_argument('--' + kind, type=Path, required=True)
        stage.add_argument('--' + kind + '-sha256', required=True)
    argv = sys.argv[1:]
    if argv[:1] == ['--inventory']:
        argv[0] = 'inventory'
    args = parser.parse_args(argv)
    try:
        if args.mode == 'inventory':
            report = inventory(args.repo, args.store)
            print(json.dumps(report, sort_keys=True))
            return int(report['missing_indexes'] != 0)
        print(json.dumps(prepare(args), sort_keys=True))
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError, yaml.YAMLError) as exc:
        print(json.dumps(dict(status='BLOCKED', error=str(exc), allow_release=False)), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
