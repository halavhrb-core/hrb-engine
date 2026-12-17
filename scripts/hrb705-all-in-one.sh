#!/usr/bin/env bash
# HRB705. Release builder and offline installer. The distributed copy pins the ZIP.
set -euo pipefail
umask 077
if (( EUID == 0 )); then
    export PATH=/usr/local/sbin:/usr/local/bin:/usr/lib/postgresql/16/bin:/usr/sbin:/usr/bin:/sbin:/bin
fi
exec env -i PATH="$PATH" LC_ALL=C.UTF-8 HOME="${HOME:-/nonexistent}" \
    GIT_ALLOW_PROTOCOL=file GIT_TERMINAL_PROMPT=0 GIT_NO_REPLACE_OBJECTS=1 \
    GIT_NO_LAZY_FETCH=1 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    python3 -IB - "${BASH_SOURCE[0]}" "$@" <<'HRB_PY'
import argparse, hashlib, json, os, re, shutil, socket, stat, subprocess as sp
import sys, tempfile, time, urllib.parse, zipfile
from pathlib import Path
from contextlib import contextmanager

PIN = 'UNBOUND'
ME = Path(sys.argv[1]).resolve(strict=True)
ZIP = 'HRB705-Final-Complete-R5.zip'
BUNDLE = 'hrb705-full.bundle'
NAME = 'hrb705-all-in-one.sh'
BASE = Path('/opt/hrb705')
ANCHOR = Path('/opt/hrb-engine')
REF = 'refs/remotes/origin/hrb-phase3-orchestration'
DRAFT = 'refs/remotes/origin/work/hrb-24-e2e-20261014'
INDEX = 'SHA256SUMS'
LIMIT = 16 * 1024**3
MAX_FILES = 400000
R4 = 'c8e3669e4f27b59a0dbbd831eacb9bd7a55d473f'


def check(condition, code):
    if not condition:
        raise ValueError(code)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def command(*args, cwd=None, timeout=900):
    return sp.check_output(args, cwd=cwd, stdin=sp.DEVNULL, stderr=sp.PIPE, timeout=timeout)


def git(repo, *args):
    return command('git', '-c', 'core.hooksPath=/dev/null', *args, cwd=repo).decode().strip()


def regular(name):
    return bool(name) and not name.startswith('/') and all(
        part not in ('', '.', '..', '.git') for part in name.split('/')
    ) and not re.search(r'[\\:\x00-\x1f\x7f]', name)


def trusted(path):
    for p in (path, *path.parents):
        info = p.lstat()
        check(info.st_uid == 0 and not info.st_mode & 0o022 and
              stat.S_ISDIR(info.st_mode), 'UNTRUSTED_PATH')


def acquire(value, folder, pin):
    check(re.fullmatch('[a-f0-9]{64}', pin), 'UNBOUND_LAUNCHER')
    local = folder/'input.zip'
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme:
        check(parsed.scheme == 'https' and parsed.hostname and not parsed.username
              and not parsed.password and not parsed.fragment and parsed.port in (None,443)
              and not any(ord(c) < 32 for c in value), 'HTTPS_REQUIRED')
        # Exactly the supplied direct URL. Never follow redirects or log signed URLs.
        command('curl','--disable','--proto','=https','--fail','--silent','--max-filesize',
                str(LIMIT),'--connect-timeout','15','--max-time','1200','--output',local,
                '--',value,timeout=1210)
    else:
        src = Path(value)
        check(stat.S_ISREG(src.lstat().st_mode) and 0 < src.stat().st_size <= LIMIT, 'INPUT_FILE')
        shutil.copyfile(src, local)
    check(0 < local.stat().st_size <= LIMIT and digest(local) == pin, 'ZIP_SHA256_MISMATCH')
    return local


def unpack(path, target):
    with zipfile.ZipFile(path) as z:
        rows = z.infolist()
        check(2 <= len(rows) <= MAX_FILES and sum(r.file_size for r in rows) <= LIMIT,
              'ARCHIVE_LIMIT')
        files = {}
        for row in rows:
            name = row.filename
            check(regular(name) and name == row.orig_filename and name not in files and
                  not row.flag_bits & 1 and stat.S_IFMT(row.external_attr >> 16) in (0,stat.S_IFREG)
                  and row.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED), 'ARCHIVE_ENTRY')
            files[name] = row
        check(INDEX in files and files[INDEX].file_size <= 96*1024**2, 'INDEX_REQUIRED')
        manifest = {}
        for line in z.read(INDEX).decode().splitlines():
            sig, sep, name = line.partition('  ')
            check(sep and name not in manifest and name != INDEX and
                  re.fullmatch('[0-9a-f]{64}', sig), 'INVALID_INDEX')
            manifest[name] = sig
        check(set(manifest) == set(files)-{INDEX}, 'INDEX_COVERAGE')
        target.mkdir(mode=0o700)
        for name, sig in manifest.items():
            entry = target/name
            entry.parent.mkdir(exist_ok=True, parents=True)
            with z.open(files[name]) as src, entry.open('xb') as out:
                shutil.copyfileobj(src, out)
            check(digest(entry)==sig, 'FILE_SHA256_MISMATCH')
            entry.chmod(0o700 if files[name].external_attr >> 16 & 0o111 else 0o600)
        (target/INDEX).write_bytes(z.read(INDEX))
        meta = json.loads((target/'release.json').read_bytes())
        check(meta['format'] == 5 and meta['payload_files'] == len(manifest)
              and re.fullmatch('[0-9a-f]{40}', meta['sha']), 'RELEASE_MANIFEST')
        return meta


def write_archive(payload, output, meta):
    paths = {}
    for p in sorted(payload.rglob('*')):
        name = p.relative_to(payload).as_posix()
        check(regular(name) and not p.is_symlink() and (p.is_dir() or p.is_file())
              and name not in (INDEX,'release.json'), 'UNSAFE_PAYLOAD')
        if p.is_file():
            paths[name] = p
    meta.update(format=5, payload_files=len(paths)+1)
    info = json.dumps(meta, sort_keys=True, indent=2).encode()+b'\n'
    records = {'release.json':hashlib.sha256(info).hexdigest()}
    with zipfile.ZipFile(output,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=4) as z:
        z.writestr('release.json',info)
        for name,p in paths.items():
            records[name]=digest(p)
            z.write(p,name)
        z.writestr(INDEX,''.join(records[k]+'  '+k+'\n' for k in sorted(records)))
    return digest(output)


def full_history(repo, sha):
    check(git(repo,'rev-parse','HEAD') == sha and
          git(repo,'rev-parse','--is-shallow-repository') == 'false', 'FULL_HISTORY_REQUIRED')
    git(repo,'fsck','--full','--no-dangling',sha)
    git(repo,'merge-base','--is-ancestor',R4,sha)
    count=len(git(repo,'ls-tree','-r','--name-only','-z',sha).split('\0'))-1
    check(count>=3321, 'SOURCE_INCOMPLETE')
    return count


def restore(payload, repo, meta):
    sha=meta['sha']
    bundle=payload/BUNDLE
    check(digest(bundle) == meta['bundle_sha256'], 'BUNDLE_DIGEST')
    check(git(payload,'bundle','list-heads',bundle,'HEAD') == sha+' HEAD', 'BUNDLE_HEAD')
    git(payload, 'clone','--quiet','--no-checkout','--no-local',bundle,repo)
    git(repo, 'bundle','verify',bundle)
    check(full_history(repo,sha)==meta['tracked_files'], 'TREE_COUNT_MISMATCH')
    check(git(repo, 'rev-parse', 'HEAD^{tree}')==meta['tree'], 'TREE_MISMATCH')
    # Read the checkout helper only from the pinned commit, never from a loose ZIP file.
    src = command('git','show',sha+':scripts/hrb705/ci.py', cwd=repo)
    check(hashlib.sha256(src).hexdigest()==meta['ci_sha256'], 'CI_RUNNER_DRIFT')
    helper={'__file__':str(repo/'scripts/hrb705/ci.py'),'__name__':'_verified_checkout'}
    exec(compile(src,helper['__file__'],'exec'),helper)
    helper['sparse_checkout'](repo,sha)
    cache=payload/'cache'
    verify_cache(cache,repo,helper,meta)
    check(git(repo,'status','--porcelain','--untracked-files=all')=='','SOURCE_DIRTY')
    return repo


def verify_cache(cache, repo, ci, meta):
    record=json.loads((cache/'cache-receipt.json').read_bytes())
    audit=json.loads((cache/'audit.json').read_bytes())
    pin=digest(cache/'audit.json')
    check(record['status']=='CACHE_VERIFIED' and pin == meta['audit_sha256'] ==
          record['audit']['audit_sha256'] == (cache/'audit.sha256').read_text().strip()
          and record['audit']['high_critical']==0 and
          audit['request_sha256']==record['audit']['audit_request_sha256'] and
          0 <= time.time()-audit['observed_unix'] <= 86400, 'AUDIT_NOT_VERIFIED')
    check(digest(repo/'pnpm-lock.yaml') == record['lock_sha256'] == audit['pnpm_lock_sha256']
          and digest(repo/'package.json') == meta['package_sha256'], 'LOCK_DRIFT')
    check((cache/'.pnpm-store/v10').is_dir() and
          ci['tree_hash'](cache/'.pnpm-store') == record['pnpm_store_sha256'] and
          ci['tree_hash'](cache/'wheels') == record['wheels_sha256'], 'CACHE_DRIFT')


def pack(args):
    repo = ME.parents[1]
    check(PIN=='UNBOUND' and ME==repo/'scripts'/NAME and os.geteuid()!=0, 'BUILD_FROM_REPOSITORY')
    check(git(repo,'status','--porcelain','--untracked-files=all')=='','SOURCE_DIRTY')
    sha=git(repo,'rev-parse','HEAD')
    count=full_history(repo,sha)
    sys.path.insert(0,str(repo/'scripts/hrb705'))
    import activate, ci
    cache, proof, dest = [Path(s).resolve() for s in args]
    check(not dest.is_relative_to(repo) and not dest.exists() and not cache.is_symlink(),
          'USE_NEW_OUTPUT_DIRECTORY')
    identity=activate.verify_ci(proof,sha,ci.PIN)
    verified=json.loads((proof/'receipt.json').read_bytes())
    check(verified['steps_passed']==33 and verified['steps_failed']==0 and
          verified['jobs'][-1]['steps'][-1]['audit_sha256']==digest(cache/'audit.json'),
          'CI_NOT_SEALED')
    with tempfile.TemporaryDirectory(dir=dest.parent) as td:
        tmp=Path(td)
        payload,out=tmp/'payload',tmp/'out'
        payload.mkdir()
        out.mkdir()
        shutil.copytree(cache,payload/'cache',symlinks=True)
        check(ci.tree_hash(cache)==ci.tree_hash(payload/'cache'), 'CACHE_COPY')
        git(repo,'bundle','create',payload/BUNDLE,'HEAD')
        check(git(repo,'rev-parse','HEAD')==sha, 'HEAD_MOVED')
        shutil.copyfile(proof/'receipt.json',payload/'ci-receipt.json')
        meta=dict(sha=sha, tree=git(repo,'rev-parse','HEAD^{tree}'), tracked_files=count,
                  bundle_sha256=digest(payload/BUNDLE), ci_sha256=digest(repo/'scripts/hrb705/ci.py'),
                  audit_sha256=digest(cache/'audit.json'), package_sha256=digest(repo/'package.json'),
                  build_sha256=identity['HRB_BUILD_SHA256'])
        verify_cache(payload/'cache',repo,vars(ci),meta)
        pin=write_archive(payload,out/ZIP,meta)
        validate=tmp/'validate'
        restored=unpack(out/ZIP,validate)
        restore(validate,tmp/'probe',restored)
        external=ME.read_text().replace("PIN = 'UNBOUND'", "PIN = '"+pin+"'",1)
        (out/NAME).write_text(external)
        (out/NAME).chmod(0o700)
        out.rename(dest)
    return dict(status='PACKED',sha=sha,zip_sha256=pin,launcher_sha256=digest(dest/NAME))


def expose(path):
    path.chmod(0o755)
    for directory, dirs, files in os.walk(path):
        if '.git' in dirs:
            dirs.remove('.git')
        for name in dirs+files:
            item=Path(directory)/name
            check(not item.is_symlink(), 'LINK_IN_RUNTIME')
            item.chmod(0o755 if item.is_dir() or item.stat().st_mode & 0o111 else 0o644)


def install(value, mode):
    live=mode!='verify'
    if live:
        check(os.geteuid()==0 and socket.gethostname().split('.')[0].lower()=='hrb705','HOST_ONLY')
        trusted(BASE.parent)
        BASE.mkdir(mode=0o755,exist_ok=True)
        trusted(BASE)
        trusted(ANCHOR)
    with tempfile.TemporaryDirectory(dir=BASE if live else None,prefix='hrb705-') as td:
        folder=Path(td)
        payload,repo=folder/'payload',folder/'source'
        archive=acquire(value,folder,PIN)
        meta=unpack(archive,payload)
        sha=meta['sha']
        if live:
            refs=[REF,DRAFT] if mode=='ci' else [REF]
            check(any(git(ANCHOR,'for-each-ref','--format=%(objectname)',ref)==sha
                      for ref in refs), 'UNAPPROVED_REVISION')
        restore(payload,repo,meta)
        plan=json.loads(command('python3','-IB','scripts/hrb705/r5_host.py','--dry-run',cwd=repo))
        check(plan['status']=='DRY_RUN' and plan['planned_steps']==33 and
              plan['planned_jobs']==5, 'INVALID_PLAN')
        if not live:
            return dict(status='PACKAGE_VERIFIED',sha=sha,tracked=meta['tracked_files'],
                        verified=meta['payload_files'],index_files=1,production_accepted=False)
        cache=folder/'cache'
        (payload/'cache').rename(cache)
        expose(repo)
        expose(cache)
        folder.chmod(0o711)
        # The private archive and the Git object store are never made service-readable.
        proc=sp.run(['python3','-IB','scripts/hrb705/r5_host.py','--'+mode,sha,
                     '--cache',cache,'--package-build',meta['build_sha256']],cwd=repo,
                    stdin=sp.DEVNULL,stdout=sp.PIPE,stderr=sp.PIPE)
        result=json.loads(proc.stdout)
        check(result.get('sha')==sha and (proc.returncode==0)==(result['status']=='PASS'),
              'HOST_RECEIPT_MISMATCH')
        return result


def main():
    parser=argparse.ArgumentParser(description='HRB705 offline R5')
    action=parser.add_mutually_exclusive_group()
    action.add_argument('--dry-run',action='store_true')
    action.add_argument('--verify',action='store_true')
    action.add_argument('--ci',action='store_true')
    action.add_argument('--pack',nargs=3,metavar=('CACHE','PASSED_CI','OUTPUT'))
    parser.add_argument('archive',nargs='?')
    args=parser.parse_args(sys.argv[2:])
    if args.dry_run:
        check(not args.archive and ME.parent.name=='scripts' and PIN=='UNBOUND', 'USE_REPOSITORY_LAUNCHER')
        check(os.geteuid()!=0,'DRY_RUN_AS_UNPRIVILEGED_USER')
        return json.loads(command('python3','-IB','scripts/hrb705/r5_host.py','--dry-run',cwd=ME.parents[1]))
    check(bool(args.pack)!=bool(args.archive),'ONE_INPUT_REQUIRED')
    if args.pack:
        return pack(args.pack)
    return install(args.archive,'verify' if args.verify else 'ci' if args.ci else 'apply')


if __name__=='__main__':
    try:
        result=main()
    except Exception as error:
        reason=str(error) if isinstance(error,ValueError) and re.fullmatch('[A-Z0-9_]+',str(error)) else type(error).__name__
        result=dict(status='BLOCKED',reason=reason,production_accepted=False)
    print(json.dumps(result,sort_keys=True))
    sys.exit(int(result['status']=='BLOCKED'))
HRB_PY
