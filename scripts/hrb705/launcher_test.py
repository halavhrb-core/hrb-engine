"""Offline tests for the actual embedded launcher, with throwaway Git objects."""
import hashlib
import json
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch, Mock
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import ci
import r5_host
SCRIPT = HERE.parent/'hrb705-all-in-one.sh'


def load():
    program=SCRIPT.read_text().split("<<'HRB_PY'\n",1)[1].rsplit('\nHRB_PY',1)[0]
    context={'__name__':'test_launcher'}
    with patch.object(sys,'argv',['-',str(SCRIPT)]):
        exec(compile(program,str(SCRIPT),'exec'),context)
    return context


class Bootstrap(unittest.TestCase):
    def setUp(self):
        self.d=load()
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.data=self.root/'payload'
        self.data.mkdir()
        self.path=self.root/'archive.zip'
        self.out=self.root/'out'

    def test_dry_run_does_not_install(self):
        run=subprocess.run(['bash',SCRIPT,'--dry-run'],capture_output=True,check=True)
        plan=json.loads(run.stdout)
        self.assertEqual((plan['planned_jobs'], plan['planned_steps']), (5,33))
        self.assertEqual(plan['parts']['origin']['planned_requests'],23)
        self.assertEqual(plan['parts']['daily']['verified_operations'],0)
        self.assertFalse(plan['production_accepted'])
        self.assertEqual(plan['production_writes'],0)

    def test_entrypoint_denies_unbound(self):
        subprocess.run(['bash','-n',SCRIPT],check=True)
        r=subprocess.run(['bash',SCRIPT,'--verify',self.path],capture_output=True)
        self.assertNotEqual(r.returncode,0)
        self.assertEqual(json.loads(r.stdout)['reason'],'UNBOUND_LAUNCHER')

    def test_198_payloads_plus_one_external_index(self):
        for i in range(197):
            (self.data/str(i)).write_text(str(i))
        pin=self.d['write_archive'](self.data,self.path,dict(sha='e'*40))
        self.assertEqual(pin,ci.digest(self.path))
        self.assertEqual(self.d['unpack'](self.path,self.out)['payload_files'],198)
        self.assertEqual(len(list(self.out.iterdir())),199)
        self.assertEqual(len((self.out/'SHA256SUMS').read_text().splitlines()),198)
        self.assertNotIn('SHA256SUMS',(self.out/'SHA256SUMS').read_text())

    def test_unlisted_member(self):
        self.d['write_archive'](self.data,self.path,dict(sha='e'*40))
        with zipfile.ZipFile(self.path,'a') as z:
            z.writestr('extra','a')
        with self.assertRaisesRegex(ValueError,'INDEX_COVERAGE'):
            self.d['unpack'](self.path,self.out)

    def test_bad_paths_and_symlink(self):
        for name in ['../out','/tmp/path','a//b','a/./b','.git/config','link','a\\x']:
            with self.subTest(name=name):
                with zipfile.ZipFile(self.path,'w') as z:
                    item=zipfile.ZipInfo(name)
                    if name=='link':
                        item.external_attr=(stat.S_IFLNK|0o777)<<16
                    z.writestr(item,b'abc')
                    z.writestr('SHA256SUMS','')
                with self.assertRaisesRegex(ValueError,'ARCHIVE_ENTRY'):
                    self.d['unpack'](self.path,self.out)

    def test_corrupt_and_recursive_index(self):
        for key,msg in [('a','FILE_SHA256_MISMATCH'),('SHA256SUMS','INVALID_INDEX')]:
            with zipfile.ZipFile(self.path,'w') as z:
                z.writestr('a','data')
                z.writestr('SHA256SUMS','a'*64+'  '+key+'\n')
            with self.assertRaisesRegex(ValueError,msg):
                self.d['unpack'](self.path,self.out)

    def test_acquire_and_bad_digest(self):
        self.path.write_bytes(b'original')
        self.d['acquire'](str(self.path),self.root,ci.digest(self.path))
        with self.assertRaisesRegex(ValueError,'ZIP_SHA256_MISMATCH'):
            self.d['acquire'](str(self.path),self.root,'a'*64)
        for url in ('http://example.invalid','https://user:pw@example.invalid','file:///etc/hosts'):
            with self.assertRaisesRegex(ValueError,'HTTPS_REQUIRED'):
                self.d['acquire'](url,self.root,'a'*64)

    def test_https_download_uses_direct_url_without_redirects(self):
        def curl(*cmd,**kw):
            self.assertEqual(cmd[0:4],('curl','--disable','--proto','=https'))
            self.assertNotIn('--location',cmd)
            cmd[cmd.index('--output')+1].write_bytes(b'data')
        with patch.dict(self.d,command=curl):
            self.d['acquire']('https://example.invalid/output.zip', self.root,
                              hashlib.sha256(b'data').hexdigest())

    def test_build_digest_mismatch_prevents_application(self):
        job=Mock(mode='apply',sha='a'*40,data={'expected_build':'b'*64})
        with patch.object(r5_host,'check_ci',return_value={'build_sha256':'c'*64}):
            with self.assertRaisesRegex(ValueError,'PACKAGE_BUILD_DRIFT'):
                r5_host.execute(job)
        job.deploy.assert_not_called()

    def test_cache_requires_independent_pin(self):
        job=Mock(settings={'HRB_CI_AUDIT_SHA256':'f'*64},env={},data={})
        (self.data/'audit.json').write_text('{}')
        with patch.object(r5_host.r4,'trust',side_effect=lambda p,**kw:p):
            with self.assertRaisesRegex(ValueError,'HOST_AUDIT_PIN'):
                r5_host.attach_cache(job,self.data,'a'*64)
            job.settings['HRB_CI_AUDIT_SHA256']=ci.digest(self.data/'audit.json')
            r5_host.attach_cache(job,self.data,'a'*64)
        self.assertEqual(job.settings['HRB_CI_PNPM_STORE'],str(self.data/'.pnpm-store'))
        self.assertEqual(job.data['expected_build'],'a'*64)

    def test_unshallow_bundle_restores_pinned_objects_and_rejects_wrong_sha(self):
        src=self.root/'fixture'
        (src/'scripts/hrb705').mkdir(parents=True)
        shutil.copyfile(HERE/'ci.py',src/'scripts/hrb705/ci.py')
        git=self.d['git']
        git(src,'init','-q')
        git(src,'config','user.name','test')
        git(src,'config','user.email','test@example.invalid')
        git(src,'add','.')
        git(src,'commit','-qm','fixture')
        previous=git(src,'rev-parse','HEAD')
        (src/'package.json').write_text('{}')
        (src/'pnpm-lock.yaml').write_text('fixture')
        git(src,'add','.')
        git(src,'commit','-qm','next')
        head=git(src,'rev-parse','HEAD')
        bundle=self.data/'hrb705-full.bundle'
        git(src,'bundle','create',bundle,'HEAD')
        meta=dict(sha=head, tree=git(src,'rev-parse','HEAD^{tree}'),tracked_files=3,
                  bundle_sha256=ci.digest(bundle), ci_sha256=ci.digest(HERE/'ci.py'))
        with self.assertRaisesRegex(ValueError,'BUNDLE_HEAD'):
            self.d['restore'](self.data,self.out,dict(meta,sha=previous))
        with self.assertRaisesRegex(ValueError,'SOURCE_INCOMPLETE'):
            with patch.dict(self.d,R4=previous):
                self.d['full_history'](src,head)
        with patch.dict(self.d,full_history=lambda repo,sha:3,verify_cache=lambda *args:None):
            self.d['restore'](self.data,self.out,meta)
        self.assertEqual(git(self.out,'rev-parse','HEAD^'),previous)
        self.assertEqual(git(self.out,'rev-parse','--is-shallow-repository'),'false')
        self.assertEqual(ci.digest(self.out/'scripts/hrb705/ci.py'),ci.digest(HERE/'ci.py'))


if __name__=='__main__':
    unittest.main()
