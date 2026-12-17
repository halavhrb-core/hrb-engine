"""HRB705: isolated CI, prepared release, verified cutover, local registry commit."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import signal
import socket
import stat
import subprocess as sp
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from postgres import ROOT, Database, file_sha, need, plan

REPO = Path('/opt/hrb-engine')
RELEASES = Path('/opt/hrb/releases')
CURRENT = Path('/opt/hrb-engine-current')
HOME = Path('/var/lib/hrb705')
REF = 'refs/remotes/origin/hrb-phase3-orchestration'
DRAFT = 'refs/remotes/origin/work/hrb-24-e2e-20261014'
WORKFLOW = '.github/workflows/hrb-canonical-ci.yml'
JOBS = ['workflow-definitions', 'platform-identity', 'postgresql-contract', 'quality', 'asset-inventory']
KEYS = {'HRB_MEDIA_UNITS', 'HRB_BG_UNITS', 'HRB_MEDIA_CPUS', 'HRB_BG_CPUS',
        'HRB_BG_QUOTA', 'HRB_TLS_MODE', 'HRB_TLS_PROXY', 'HRB_ACME_EMAIL',
        'HRB_ACME_WEBROOT', 'HRB_ORIGIN_CA_SHA256', 'HRB_NGINX_SITE',
        'HRB_CI_PNPM_STORE', 'HRB_CI_WHEELS', 'HRB_CI_AUDIT_FILE', 'HRB_CI_AUDIT_SHA256'}
PLATFORM = 'hrb-platform.service'
FRONTEND = 'hrb-frontend.service'


def run(*cmd, cwd=ROOT, timeout=90, env=None, **kw):
    return sp.run(cmd, cwd=cwd, env=env, check=True, timeout=timeout,
                  stdout=sp.PIPE, stderr=sp.PIPE, **kw).stdout.decode().strip()


def save(path, data):
    new = path.with_name(path.name+'.tmp')
    with new.open('w') as f:
        json.dump(data, f, sort_keys=True)
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(new, path)


def trust(path, directory=False, private=False):
    for p in [path,*path.parents]:
        s = p.lstat()
        check = stat.S_ISDIR if directory or p != path else stat.S_ISREG
        need(check(s.st_mode) and s.st_uid == 0 and not s.st_mode & 0o022, 'UNTRUSTED_HOST_FILE')
    need(not private or path.stat().st_mode & 0o077 == 0, 'PRIVATE_MODE')
    return path


def read_settings():
    settings = {}
    for line in trust(Path('/etc/hrb/hrb705.conf'), private=True).read_text().splitlines():
        if not line.strip() or line.strip().startswith('#'):
            continue
        key, _, value = line.partition('=')
        need(key in KEYS and key not in settings and value and len(value) < 1024 and
             all(ord(c) >= 32 for c in value), 'CONFIG_FORMAT')
        settings[key] = value
    need(settings.get('HRB_MEDIA_UNITS'), 'CONFIG_MEDIA')
    return settings


def dry_run():
    paths, migration_digest = plan()
    data = {}
    for tool in ['origin', 'resources', 'registry', 'n8n', 'runner']:
        script = ROOT/'scripts/hrb-register-runner.sh' if tool == 'runner' else HERE/(tool+'.sh')
        data[tool] = json.loads(run('bash',script,'--dry-run'))
    need(data['origin']['probes']==0 and data['runner']['registered']==0 and
         data['resources']['media_restarts']==0 and data['n8n']['mutations']==0 and
         data['registry']['inserted']==0, 'DRY_RUN_MUTATION')
    return dict(status='DRY_RUN', migration_files=len(paths), plan_sha256=migration_digest,
                workflow_sha256=file_sha(ROOT/WORKFLOW), parts=data, production_writes=0,
                external_requests=0, media_restarts=0)


def canonical(sha, allow_draft=False):
    need(re.fullmatch('[a-f0-9]{40}',sha), 'EXPECTED_SHA')
    approved = [REF,DRAFT] if allow_draft else [REF]
    need(any(run('git','for-each-ref','--format=%(objectname)',ref,cwd=REPO) == sha
             for ref in approved), 'UNVERIFIED_LOCAL_HEAD')
    need(run('git','rev-parse','HEAD')==sha and
         not run('git','status','--porcelain','--untracked-files=all','--','.',
                 ':(exclude)dist',':(exclude)artifacts'),
         'UNTRUSTED_LAUNCHER')


def tree_hash(root):
    need(root.is_dir() and not root.is_symlink(), 'MISSING_DIST')
    h = hashlib.sha256()
    for p in sorted(root.rglob('*'),key=lambda f:f.relative_to(root).as_posix()):
        need(not p.is_symlink() and (p.is_dir() or p.is_file()), 'DIST_SPECIAL_FILE')
        if p.is_file():
            h.update(p.relative_to(root).as_posix().encode()+b'\0'+file_sha(p).encode()+b'\n')
    return h.hexdigest()


def verify_ci(folder, sha, workflow_digest):
    result = json.loads((folder/'receipt.json').read_bytes())
    need(result['sha']==sha and result['workflow_sha256']==workflow_digest and
         result['scope'] in ('archive','git') and result['status']=='PASS' and
         result.get('hosted') is False and result.get('steps_passed')==33 and
         result.get('steps_failed')==result.get('steps_blocked')==0 and
         result['passed']==5 and result['failed']==result['skipped']==result['test_skips']==0,
         'CI_NOT_ACCEPTED')
    need([r['id'] for r in result['jobs']]==JOBS, 'CI_JOB_DRIFT')
    from ci import BROKER, jobs, translate
    definitions=jobs(ROOT)
    for row in result['jobs']:
        original = definitions[row['id']]['steps']
        need([s.get('source_sha256') for s in row['steps']]==
             [hashlib.sha256(s['run'].encode()).hexdigest() for s in original if 'run' in s],
             'CI_COMMAND_DRIFT')
        need([s.get('local_sha256') for s in row['steps']]==
             [hashlib.sha256(translate(s['run']).encode()).hexdigest() for s in original if 'run' in s],
             'CI_LOCAL_COMMAND_DRIFT')
        if row['id']=='quality':
            need(row.get('broker')==BROKER, 'CI_BROKER_DRIFT')
        required = {name for s in original if s.get('uses')=='actions/upload-artifact@v6'
                    for name in s['with']['path'].splitlines()}
        need(set(row['artifacts'])==required, 'CI_ARTIFACT_SET')
        need(row['status']=='PASS' and len(row['steps'])==row['expected']>0 and
             all('blocked' not in s and s.get('ok') is True and s.get('exit')==s.get('skips')==0
                 for s in row['steps']), 'CI_STEP_FAILED')
        for number, step in enumerate(row['steps'], 1):
            log = folder / row['id'] / f'{number:02d}.log'
            need(log.is_file() and not log.is_symlink() and log.resolve().is_relative_to(folder.resolve())
                 and file_sha(log)==step.get('log_sha256'), 'CI_LOG_DRIFT')
        for rel, digest in row['artifacts'].items():
            p = folder / row['id'] / rel
            need(p.resolve().is_relative_to(folder / row['id'] / 'artifacts')
                 and file_sha(p)==digest, 'CI_EVIDENCE_DRIFT')
    need(sum(r['expected'] for r in result['jobs'])==33,'CI_COUNT_DRIFT')
    audit = result['jobs'][-1]['steps'][-1]
    need(os.getenv('HRB_CI_AUDIT_SHA256',audit.get('audit_sha256'))==audit.get('audit_sha256'),
         'ADVISORY_PIN_MISMATCH')
    need(audit.get('high_critical')==0 and re.fullmatch('[0-9a-f]{64}',audit.get('audit_sha256','')),
         'UNVERIFIED_ADVISORY')
    dist = folder / 'dist'
    for name in ('index.js','public/index.html','smart-edge/hrb-smart-edge.mjs',
                 'smart-edge/hrb-camera-recovery.mjs','smart-edge/package.json'):
        need((dist/name).is_file() and (dist/name).stat().st_size>0,'BUILD_INCOMPLETE')
    digest = tree_hash(dist)
    need(result['dist_sha256']==result['jobs'][3]['dist_sha256']==digest, 'CI_DIST_DRIFT')
    return dict(HRB_BUILD_SHA256=digest, HRB_CI_RECEIPT_SHA256=file_sha(folder/'receipt.json'),
                HRB_ASSET_DIGEST=file_sha(dist/'public/index.html'))


def swap(target):
    tmp = CURRENT.with_name('.hrb705-switch-'+os.urandom(8).hex())
    tmp.symlink_to(target)
    os.replace(tmp,CURRENT)


def transient(root, cpus, writable, args, settings):
    # A non-root service receives neither the host network, deployment credentials nor Docker.
    flags = ['systemd-run','--wait','--pipe','--collect','--quiet','--service-type=exec',
             '--uid=hrb-ci','--slice=hrb-autonomy-bg.slice','--working-directory='+str(root)]
    for value in ('Nice=19','IOSchedulingClass=idle','CPUAffinity='+cpus, 'AllowedCPUs='+cpus,
                  'ProtectSystem=strict','ProtectHome=yes','PrivateNetwork=yes','PrivateTmp=yes',
                  'PrivateDevices=yes','NoNewPrivileges=yes','CapabilityBoundingSet=',
                  'InaccessiblePaths=-/etc/hrb -/run/docker.sock -/run/postgresql -/run/containerd',
                  'ReadWritePaths='+str(writable),'UMask=0077','RuntimeMaxSec=3900'):
        flags.extend(['-p',value])
    env = dict(PATH=os.environ['PATH'], HOME=str(writable), LC_ALL='C.UTF-8',
               COREPACK_ENABLE_NETWORK='0', npm_config_manage_package_manager_versions='false',
               npm_config_registry='http://127.0.0.1:1/', CI='true')
    env.update({k:v for k,v in settings.items() if k.startswith('HRB_CI_')})
    for k,v in env.items():
        flags.append('--setenv='+k+'='+v)
    return run(*flags,'--',*args,timeout=3950)


def seal_tree(directory, dependencies=False):
    # Called after the private unit exits. Never follow a link or chmod a shared inode.
    need(not directory.is_symlink() and directory.is_dir(), 'UNSAFE_BUILD')
    for item in [directory,*directory.rglob('*')]:
        info = item.lstat()
        if stat.S_ISLNK(info.st_mode):
            need(dependencies and not os.path.isabs(os.readlink(item)) and
                 item.resolve(strict=True).is_relative_to(directory), 'BUILD_LINK')
            os.lchown(item,0,0)
            continue
        need(item.is_dir() or (item.is_file() and info.st_nlink==1), 'UNSAFE_BUILD_ITEM')
        os.chown(item,0,0)
        item.chmod(0o755 if item.is_dir() or info.st_mode&0o111 else 0o644)


class Launch:
    def __init__(self, sha, mode):
        self.sha, self.mode = sha, mode
        self.settings = read_settings()
        self.root = RELEASES/sha
        self.live = False
        self.steps = []
        self.pending = []
        self.data = dict(sha=sha,mode=mode,stages=self.steps,status='PENDING')
        self.state = Path(tempfile.mkdtemp(dir=HOME,prefix='txn-'))
        self.ci = HOME / ('ci-'+sha)
        self.env = dict(os.environ,**self.settings,HRB_STATE_DIR=str(self.state),
                        HRB_SHA=sha,HRB_ROOT=str(self.root),HRB_RELEASE_SHA=sha)
        self.mark('init')

    def mark(self, tag):
        self.steps.append(tag)
        save(self.state/'transaction.json', self.data)

    def component(self, tool, action):
        repo = self.root if self.live else ROOT
        result = run('bash',repo/'scripts/hrb705'/(tool+'.sh'),'--'+action,
                     cwd=repo,env=self.env,timeout=900)
        body = json.loads(result) if result else {}
        save(self.state/(tool+'-'+action+'.json'),body)
        self.mark(tool+'-'+action)
        return body

    def rollback(self):
        failures = []
        for name, fn in reversed(self.pending):
            try:
                fn()
            except Exception:
                failures.append(name)
        self.data.update(status='BLOCKED',rollback_failures=failures,
                         database_restored=False,media_restarts=0)
        self.mark('stopped')

    def isolate(self):
        self.component('resources','apply')
        self.cpus = run('bash',HERE/'resources.sh','--print-bg-cpus',env=self.env)
        need(re.fullmatch(r'[0-9]+(?: [0-9]+)*',self.cpus), 'CPU_MASK')
        account = pwd.getpwnam('hrb-ci')
        need(account.pw_uid != 0 and len(os.getgrouplist('hrb-ci',account.pw_gid))==1
             and account.pw_gid!=0, 'CI_PRIVILEGES')
        need(account.pw_shell in ('/usr/sbin/nologin','/sbin/nologin','/bin/false'),'CI_USER_LOGIN')
        self.user = account.pw_uid
        for name in ('HRB_CI_PNPM_STORE','HRB_CI_WHEELS','HRB_CI_AUDIT_FILE'):
            trust(Path(self.settings[name]),directory=name!='HRB_CI_AUDIT_FILE')
        audit = Path(self.settings['HRB_CI_AUDIT_FILE'])
        need(file_sha(audit)==self.settings['HRB_CI_AUDIT_SHA256'] and
             0 <= time.time()-json.loads(audit.read_bytes())['observed_unix'] <= 86400,'STALE_ADVISORY')

    def run_ci(self):
        self.isolate()
        need(not self.ci.exists(), 'CI_ALREADY_SEALED')
        with tempfile.TemporaryDirectory(dir=HOME,prefix='job-') as tmp:
            scratch = Path(tmp)
            scratch.chmod(0o711)
            archive = scratch/'source.tar'
            from ci import make_archive
            make_archive(REPO, self.sha, archive)
            archive.chmod(0o644)
            run('runuser','-u','hrb-ci','--','test','-r',HERE/'ci.py')
            out = scratch/'work'
            out.mkdir()
            os.chown(out,self.user,-1)
            path = out/'results'
            try:
                transient(ROOT,self.cpus,out,['/bin/bash','scripts/hrb-local-ci-runner.sh','--run',
                    '--output',str(path),'--archive',str(archive),'--archive-sha256',file_sha(archive)],self.settings)
            finally:
                if (path/'receipt.json').is_file() and not any(p.is_symlink() for p in (out,path,path/'receipt.json')):
                    shutil.copyfile(path/'receipt.json',self.state/'ci.json')
            seal_tree(path)
            path.chmod(0o700)
            self.data.update(verify_ci(path,self.sha,file_sha(ROOT/WORKFLOW)))
            path.rename(self.ci)
        self.mark('ci-sealed')

    def prepare(self):
        self.isolate()
        trust(self.ci,directory=True,private=True)
        self.env.update(verify_ci(self.ci,self.sha,file_sha(ROOT/WORKFLOW)))
        self.data.update(build=self.env['HRB_BUILD_SHA256'], ci=self.env['HRB_CI_RECEIPT_SHA256'])
        audit_hash = json.loads((self.ci/'receipt.json').read_bytes())['jobs'][-1]['steps'][-1]['audit_sha256']
        need(audit_hash==self.settings['HRB_CI_AUDIT_SHA256'],'AUDIT_DRIFT')
        if self.mode=='apply':
            need(self.component('registry','check')['verified']==106,'INCOMPLETE_EVIDENCE')
        for name in (PLATFORM,FRONTEND):
            run('systemctl','is-active','--quiet',name)
        need(CURRENT.is_symlink(),'NO_ROLLBACK_TARGET')
        self.old = CURRENT.resolve(strict=True)
        need(self.old!=self.root and (self.old/'dist/index.js').is_file(), 'NO_PREVIOUS_RELEASE')
        trust(self.old, directory=True)
        self.database = Database(self.platform_db(),self.state)
        self.database.health()
        mask=os.umask(0o022)
        try:
            RELEASES.mkdir(parents=True,exist_ok=True,mode=0o755)
            trust(RELEASES,directory=True)
            from ci import EXCLUDED, sparse_checkout
            fresh = not os.path.lexists(self.root)
            if fresh:
                run('git','-c','core.hooksPath=/dev/null','worktree','add','--detach',
                    '--no-checkout',self.root,self.sha,cwd=REPO)
                sparse_checkout(self.root,self.sha)
        finally:
            os.umask(mask)
        trust(self.root,directory=True)
        need(not any(os.path.lexists(self.root/p) for p in EXCLUDED if p != 'dist'),
             'UNSAFE_RELEASE_CONTENT')
        self.live = True
        self.source_verify()
        if fresh:
            shutil.copytree(self.ci/'dist',self.root/'dist')
        need(tree_hash(self.root/'dist') == self.env['HRB_BUILD_SHA256'], 'BUILD_DRIFT')
        self.install_deps()
        for account in ('hrb-ci',run('systemctl','show','--value','-p','User',PLATFORM)):
            need(account and account!='root','UNPRIVILEGED_PLATFORM_REQUIRED')
            for rel in ('dist/index.js','dist/public/index.html','autonomy/run.mjs','node_modules/pg/package.json'):
                run('runuser','-u',account,'--','test','-r',self.root/rel)
        self.source_verify(built=True)
        self.data.update(previous=str(self.old))
        self.mark('release-ready')

    @staticmethod
    def platform_db():
        file = trust(Path('/etc/hrb/hrb-platform-canonical.env'),private=True)
        urls = re.findall(r'^DATABASE_URL=(.+)$',file.read_text(),re.M)
        need(len(urls)==1,'PLATFORM_DATABASE')
        url = urls[0].strip().strip('"').strip("'")
        pid = run('systemctl','show','--value','--property=MainPID',PLATFORM)
        need(pid.isdecimal() and int(pid)>1 and b'DATABASE_URL='+url.encode()
             in Path('/proc',pid,'environ').read_bytes().split(b'\0'),'PLATFORM_DB_DRIFT')
        return url

    def install_deps(self):
        deps = self.root/'node_modules'
        if deps.exists():
            need((self.root/'.git').is_file() and not deps.is_symlink() and
                 (self.ci/'deps.digest').is_file() and dependency_digest(deps)==
                 (self.ci/'deps.digest').read_text(),'DEPENDENCY_DRIFT')
            return
        with tempfile.TemporaryDirectory(dir=RELEASES,prefix='offline-') as folder:
            target = Path(folder)
            for name in ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','.npmrc']:
                shutil.copyfile(self.root/name,target/name)
                (target/name).chmod(0o644)
            shutil.copytree(self.root/'patches',target/'patches')
            shutil.copytree(self.settings['HRB_CI_PNPM_STORE'],target/'store',symlinks=True)
            for p in [target,*target.rglob('*')]:
                need(not p.is_symlink() and (p.is_dir() or p.is_file()),'PNPM_CACHE_ITEM')
                os.chown(p,self.user,-1)
                p.chmod(0o700 if p.is_dir() or p.stat().st_mode&0o111 else 0o600)
            transient(target,self.cpus,target,['pnpm','install','--offline','--frozen-lockfile',
                       '--prod','--ignore-scripts','--package-import-method=copy',
                       '--store-dir='+str(target/'store')],self.settings)
            seal_tree(target/'node_modules',True)
            (target/'node_modules').rename(deps)
            (self.ci/'deps.digest').write_text(dependency_digest(deps))

    def source_verify(self,built=False):
        canonical(self.sha)
        args = []
        if built:
            need(tree_hash(self.root/'dist') == self.env['HRB_BUILD_SHA256'],'BUILD_DRIFT')
            args.append(file_sha(self.root/'dist/index.js'))
        run('node','scripts/verify-release-identity.mjs',self.root,self.sha,*args,cwd=self.root)

    def recover_app(self):
        if CURRENT.resolve()==self.root:
            swap(self.old)
        need(CURRENT.resolve()==self.old,'LINK_DRIFT')
        for unit in (PLATFORM,FRONTEND):
            run('systemctl','restart',unit)
            run('systemctl','is-active','--quiet',unit)

    def probe(self):
        self.source_verify(built=True)
        need(CURRENT.resolve()==self.root,'RELEASE_MOVED')
        for unit in (PLATFORM,FRONTEND):
            run('systemctl','is-active','--quiet',unit)
        pid=run('systemctl','show','--value','--property=MainPID',PLATFORM)
        need(Path('/proc',pid,'cwd').resolve()==self.root,'WRONG_PLATFORM_WORKDIR')
        front=run('systemctl','show','--value','--property=MainPID',FRONTEND)
        values=Path('/proc',front,'environ').read_bytes().split(b'\0')
        locations=[x.split(b'=',1)[1] for x in values if x.startswith(b'HRB_FRONTEND_DIST=')]
        need(len(locations)==1 and Path(os.fsdecode(locations[0])).resolve()==self.root/'dist/public',
             'FRONTEND_DIST_DRIFT')
        self.database.health()
        result=self.component('origin','probe')
        need(result['status']=='PASS' and result['sha']==self.sha and
             result['assetDigest']==self.env['HRB_ASSET_DIGEST'] and
             result['successful_requests']==23, 'LIVE_MISMATCH')

    def deploy(self):
        self.prepare()
        self.pending.append(('workflows',lambda:self.component('n8n','rollback')))
        self.component('n8n','prepare')
        self.component('n8n','gate')
        self.data['schema_backup']=self.database.rehearse()
        self.mark('migration-rehearsal')
        self.pending.append(('tls',lambda:self.component('origin','rollback')))
        self.component('origin','apply')
        self.source_verify(built=True)
        need(CURRENT.resolve()==self.old,'ACTIVE_RELEASE_MOVED')
        self.pending.append(('app',self.recover_app))
        run('systemctl','stop',PLATFORM)
        self.data['backup']=self.database.cutover()
        self.data['migrations']=self.database.last
        self.mark('migrated')
        canonical(self.sha)
        swap(self.root)
        run('systemctl','start',PLATFORM)
        run('systemctl','restart',FRONTEND)
        self.mark('switched')
        self.wait_ready()
        self.probe()
        self.pending.append(self.pending.pop(0))  # stop new workers before restoring the previous app
        activation=self.component('n8n','activate')
        need((activation['agents'],activation['operations'],activation['schedules'])==(29,841,1),
             'SCHEDULER_NOT_READY')
        self.component('resources','verify')
        self.probe()
        self.env.update(HRB_LIVE_MATCH_SHA=self.sha,HRB_LIVE_BUILD_SHA256=self.env['HRB_BUILD_SHA256'])
        self.data['registry']=self.component('registry','apply')
        need(self.data['registry']['registered']==73,'REGISTRY_COUNT')
        self.pending.clear()

    @staticmethod
    def wait_ready():
        import http.client
        for _ in range(30):
            conn=http.client.HTTPConnection('127.0.0.1',3101,timeout=1)
            try:
                conn.request('GET','/ready')
                if conn.getresponse().status==200:
                    return
            except (OSError,http.client.HTTPException):
                pass
            finally:
                conn.close()
            time.sleep(1)
        raise ValueError('STARTUP_TIMEOUT')


def dependency_digest(base):
    h=hashlib.sha256()
    for p in sorted(base.rglob('*')):
        mode=p.lstat()
        need(mode.st_uid==0 and (p.is_symlink() or not mode.st_mode&0o022),'UNSAFE_DEPENDENCIES')
        if p.is_symlink():
            need(p.resolve(strict=True).is_relative_to(base),'UNSAFE_DEPENDENCY_LINK')
            value='link:'+os.readlink(p)
        elif p.is_file():
            value=file_sha(p)
        else:
            need(p.is_dir(),'UNSAFE_DEPENDENCY_FILE')
            continue
        h.update(p.relative_to(base).as_posix().encode()+b'\0'+value.encode()+b'\n')
    return h.hexdigest()


def main():
    ap=argparse.ArgumentParser()
    modes=ap.add_mutually_exclusive_group(required=True)
    modes.add_argument('--dry-run', action='store_true')
    for key in ('stage-media','ci','prepare','apply'):
        modes.add_argument('--'+key,metavar='SHA')
    args=ap.parse_args()
    if args.dry_run:
        return dry_run()
    sha=args.stage_media or args.ci or args.prepare or args.apply
    mode='stage-media' if args.stage_media else 'ci' if args.ci else 'prepare' if args.prepare else 'apply'
    need(os.geteuid()==0 and socket.gethostname().split('.')[0].lower()=='hrb705','HOST_ONLY')
    trust(ROOT,directory=True)
    trust(REPO,directory=True)
    canonical(sha,mode in ('stage-media','ci'))
    HOME.mkdir(mode=0o711,exist_ok=True)
    trust(HOME,directory=True)
    HOME.chmod(0o711)
    with open('/var/lock/hrb-autodeploy.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        job=Launch(sha,mode)
        for sig in (signal.SIGHUP,signal.SIGINT,signal.SIGTERM):
            signal.signal(sig,lambda *_:sys.exit(130))
        try:
            if mode=='stage-media':
                job.pending.append(('resources',lambda:job.component('resources','rollback')))
                job.component('resources','stage')
            elif mode=='ci':
                job.run_ci()
            elif mode=='prepare':
                job.prepare()
                job.component('n8n','prepare')
            else:
                job.deploy()
            job.data['status']='PASS'
            job.mark('complete')
            return job.data
        except BaseException:
            job.rollback()
            raise


if __name__=='__main__':
    try:
        print(json.dumps(main(),sort_keys=True))
    except (Exception,KeyboardInterrupt) as ex:
        code = str(ex) if isinstance(ex,ValueError) and re.fullmatch('[a-zA-Z0-9_]+',str(ex)) else type(ex).__name__
        print(json.dumps(dict(status='BLOCKED',reason=code)),file=sys.stderr)
        sys.exit(1)
