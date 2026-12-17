"""Local Git fixtures only. Never read host databases or dereference archived links."""
import io
import os
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import ci


class Archive(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.source = self.tmp/'source'
        self.source.mkdir()
        self.git('init', '-q')
        for name in ['server/source.ts', 'data/postgres/base/1', 'artifacts/old.json',
                     'dist/index.js', 'hrb-stack-backup-20260707.tar.gz', 'hrb-control-security-backups/file']:
            path = self.source/name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_text('old')
        link = self.source/ci.LINK
        link.parent.mkdir()
        link.symlink_to(ci.TARGET)
        self.sha = self.commit()

    def git(self, *command, cwd=None):
        return ci.git_bytes(cwd or self.source, '-c', 'user.name=Fixture',
                            '-c', 'user.email=fixture@example.invalid', *command).decode().strip()

    def commit(self):
        self.git('add', '-A')
        self.git('commit', '-qm', 'test')
        return self.git('rev-parse', 'HEAD')

    def check(self, path):
        self.assertEqual((path/'server/source.ts').read_text(), 'old')
        self.assertFalse(any(os.path.lexists(path/p) for p in ci.EXCLUDED))

    def test_archived_gitlink_only_at_known_revision(self):
        def record(oid):
            self.git('update-index','--add','--cacheinfo','160000,'+oid+','+ci.HISTORICAL_RELEASE)
            self.git('commit','-qm','archived ref')
            return self.git('rev-parse','HEAD')
        sha = record(ci.HISTORICAL_SHA)
        target = self.tmp/'archived'
        self.git('clone','--no-checkout','--no-local',self.source,target)
        ci.sparse_checkout(target,sha)
        self.check(target)
        self.assertEqual(self.git('status','--porcelain',cwd=target),'')
        self.assertIn(ci.HISTORICAL_SHA,self.git('ls-tree',sha,ci.HISTORICAL_RELEASE))
        with self.assertRaisesRegex(ValueError,'historical release drift'):
            ci.checked_tree(self.source,record('a'*40))

    def test_archive_preserves_commit_without_host_paths(self):
        archive = self.tmp/'source.tar'
        ci.make_archive(self.source, self.sha, archive)
        with tarfile.open(archive) as tar:
            self.assertEqual(tar.pax_headers['comment'], self.sha)
            self.assertFalse(any(ci.excluded(m.name) or m.issym() for m in tar))
            ci.unpack(tar, self.tmp/'out')
        self.check(self.tmp/'out')

    def test_full_git_tar_filters_link_before_extracting(self):
        archive = self.tmp/'source.tar'
        self.git('archive', '--output='+str(archive), self.sha)
        with tarfile.open(archive) as tar:
            self.assertEqual(tar.getmember(ci.LINK).linkname, ci.TARGET)
            ci.unpack(tar, self.tmp/'out')
        self.check(self.tmp/'out')

    def test_archive_rejects_link_drift_unsafe_names_duplicates_and_other_links(self):
        for name, link in [(ci.LINK, '/tmp/other'), ('x', ci.TARGET),
                           ('../escape', None), ('/escape', None), ('.git/config', None), ('a', None)]:
            with self.subTest(name=name):
                data = io.BytesIO()
                with tarfile.open(fileobj=data,mode='w') as tar:
                    tar.addfile(tarfile.TarInfo('a'))
                    member = tarfile.TarInfo(name)
                    if link:
                        member.type, member.linkname = tarfile.SYMTYPE, link
                    tar.addfile(member)
                data.seek(0)
                with tarfile.open(fileobj=data) as tar, self.assertRaises(ValueError):
                    ci.unpack(tar, self.tmp/'out')
                self.assertFalse((self.tmp/'out').exists())

    def test_wrong_sha_and_modified_link_rejected_before_checkout(self):
        link = self.source/ci.LINK
        link.unlink()
        link.symlink_to('/tmp/different')
        sha = self.commit()
        target = self.tmp/'clone'
        self.git('clone', '--no-checkout', '--no-local', self.source, target)
        with self.assertRaisesRegex(ValueError, 'HEAD mismatch'):
            ci.sparse_checkout(target, self.sha)
        with self.assertRaisesRegex(ValueError, 'link drift'):
            ci.sparse_checkout(target, sha)
        self.assertEqual([x.name for x in target.iterdir()], ['.git'])

    def test_clone_and_worktree_keep_objects_and_protect_existing_output(self):
        for mode in ['clone', 'worktree']:
            with self.subTest(mode=mode):
                target = self.tmp/mode/self.sha
                target.parent.mkdir()
                if mode == 'clone':
                    self.git('clone', '--no-checkout', '--no-local', self.source, target)
                else:
                    self.git('worktree', 'add', '--no-checkout', '--detach', target, self.sha)
                ci.sparse_checkout(target, self.sha)
                self.check(target)
                self.assertEqual((target/'.git').stat().st_mode & 0o077, 0)
                self.assertEqual(self.git('status', '--porcelain', cwd=target), '')
                self.assertEqual(self.git('show', 'HEAD:data/postgres/base/1',cwd=target),'old')
                (target/'dist').mkdir()
                out = target/'dist/index.js'
                out.write_text('rebuilt')
                with self.assertRaisesRegex(ValueError, 'fresh checkout'):
                    ci.sparse_checkout(target, self.sha)
                self.assertEqual(out.read_text(),'rebuilt')
                self.assertEqual(self.git('show', 'HEAD:dist/index.js',cwd=target),'old')
                self.assertEqual(self.git('rev-parse', 'HEAD', cwd=target), self.sha)
                self.assertEqual((self.source/'dist/index.js').read_text(),'old')


if __name__ == '__main__':
    unittest.main()
