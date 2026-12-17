"""R5 audit tests. Synthetic negative responses never leave temporary directories."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit as a


class AuditContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.record, cls.production = a.check_record(a.ROOT, a.RECORD)
        cls.body = a.capture(a.ROOT, cls.record, cls.production)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.issue = {'severity':'high', 'id':7, 'title':'test fixture', 'vulnerable_versions':'*'}
        self.name = next(iter(self.production)).rsplit('@',1)[0]
        self.advisories = {self.name: [self.issue]}

    def copy_lock(self):
        for path in self.record['files_sha256']:
            target = self.tmp/path
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes((a.ROOT/path).read_bytes())

    def packet(self):
        with patch.object(a, 'host_only'), patch.object(a, 'post', side_effect=[None,self.advisories]):
            return a.initial(self.record, self.production, self.body)

    def validate(self, raw):
        return a.validate_packet(a.ROOT,self.record,self.production,self.body,raw,a.digest(raw))

    def test_pinned_inventory_and_real_production_query(self):
        self.assertEqual(self.record['package_count'],1133)
        self.assertEqual(self.record['sha512_entries'],1133)
        self.assertEqual(len(self.production),888)
        self.assertEqual(self.record['production_names'],844)
        self.assertEqual(self.record['request_sha256'],a.digest(self.body))
        self.assertEqual(self.record['request_bytes'],len(self.body))
        self.assertIs(self.record['approved'],False)
        self.assertIsNone(self.record['report'])
        self.assertEqual(sum(map(len,a.parse(a.bulk_query(self.production)).values())),888)

    def test_manifest_drift(self):
        self.copy_lock()
        manifest = self.tmp/'package.json'
        data = a.parse(manifest.read_bytes())
        data['dependencies'].popitem()
        manifest.write_bytes(a.encode(data))
        with self.assertRaisesRegex(ValueError,'DIRECT_DRIFT'):
            a.check_record(self.tmp,a.RECORD)

    def test_patch_drift(self):
        self.copy_lock()
        path = next((self.tmp/'patches').glob('*.patch'))
        path.write_bytes(path.read_bytes()+b'\n')
        with self.assertRaisesRegex(ValueError,'INVENTORY_DRIFT'):
            a.check_record(self.tmp,a.RECORD)

    def test_sri_and_duplicate_key_detection(self):
        self.copy_lock()
        path = self.tmp/'pnpm-lock.yaml'
        original = path.read_bytes()
        path.write_bytes(original.replace(b'sha512-',b'sha256-',1))
        with self.assertRaisesRegex(ValueError,'SRI'):
            a.inventory(self.tmp)
        path.write_bytes(original+b"\nlockfileVersion: '9.0'\n")
        with self.assertRaisesRegex(ValueError,'DUPLICATE_KEY'):
            a.inventory(self.tmp)
        with self.assertRaisesRegex(ValueError,'DUPLICATE_KEY'):
            a.parse(b'{"high":1,"high":0}')

    def test_missing_production_pair_rejected(self):
        limited = dict(self.production)
        limited.popitem()
        with self.assertRaisesRegex(ValueError,'PROD_DEPENDENCY_DRIFT'):
            a.check_query(self.body,self.record,limited)

    def test_no_network_without_host_authorization(self):
        with patch.object(a.socket,'gethostname',return_value='sandbox'), patch.object(a,'post') as post:
            with self.assertRaisesRegex(ValueError,'HRB705_ONLY'):
                a.initial(self.record,self.production,self.body)
            post.assert_not_called()
        with patch.object(a,'capture',return_value=self.body), patch.object(a,'safe'), patch.object(a,'post') as post:
            with self.assertRaisesRegex(ValueError,'PINNED_REGISTRY_RESPONSE_MISSING'):
                a.prepare(a.ROOT,self.tmp,self.record,self.production,False)
            post.assert_not_called()

    def test_staleness_tampering_unknown_source_counts(self):
        packet,report = self.validate(self.packet())
        self.assertEqual(report['metadata']['vulnerabilities']['high'],1)
        for field,change in [('observed_unix',int(time.time())-86401),('observed_unix',int(time.time())+100),
                             ('upstream_sha256','0'*64),('production_index_sha256','0'*64),('bulk',{}),
                             ('source','http://registry.npmjs.org'+a.BULK),('manifest_sha256','0'*64)]:
            with self.subTest(field=field),self.assertRaises(ValueError):
                self.validate(a.encode({**packet,field:change}))
        packet['report']['metadata']['vulnerabilities']['high']=0
        with self.assertRaisesRegex(ValueError, 'bad severity counts'):
            self.validate(a.encode(packet))

    def test_full_does_not_omit_lower_severity(self):
        row = dict(self.issue,severity='moderate')
        response = a.bulk_to_pnpm(self.production,{self.name:[row]})
        with patch.object(a,'capture',return_value=self.body), patch.object(a,'host_only'), \
             patch.object(a,'safe',side_effect=lambda path,*_:path), patch.object(a,'post',return_value=response) as post:
            first = a.prepare(a.ROOT,self.tmp,self.record,self.production,True)
            second = a.prepare(a.ROOT,self.tmp,self.record,self.production,True)
            post.assert_called_once_with(a.FULL,self.body)
            self.assertEqual((first['network_requests'],second['network_requests']),(1,0))
            self.assertIs(second['approved'],False)
            self.assertEqual(second['counts']['moderate'],1)
            self.assertEqual(first['audit_sha256'],second['audit_sha256'])

    def test_bulk_rejects_unknown_package(self):
        with self.assertRaisesRegex(ValueError,'UNKNOWN_PACKAGE'):
            a.bulk_to_pnpm(self.production,{'package-not-in-scope':[self.issue]})

    def test_loopback_pnpm_rejects_real_query_with_synthetic_high_advisory(self):
        self.copy_lock()
        packet = self.tmp/'audit.json'
        packet.write_bytes(self.packet())
        inventory = self.tmp/a.RECORD.relative_to(a.ROOT)
        inventory.parent.mkdir(parents=True)
        inventory.write_bytes(a.RECORD.read_bytes())
        env = dict(PATH=os.environ['PATH'], HOME=str(self.tmp), CI='true', npm_config_fetch_retries='0',
                   npm_config_manage_package_manager_versions='false', COREPACK_ENABLE_NETWORK='0')
        row={}
        with patch.dict(os.environ,HRB_CI_AUDIT_FILE=str(packet),HRB_CI_AUDIT_SHA256=a.ci.digest(packet)),\
             a.ci.local_audit(self.tmp,env,row):
            result = subprocess.run(['pnpm','audit','--prod','--audit-level=high','--json'],
                                    env=env,cwd=self.tmp,capture_output=True,timeout=20)
        self.assertEqual(result.returncode,1)
        self.assertEqual(row.get('high_critical'),1,row)
        self.assertEqual(row['inventory_sha256'],a.ci.digest(a.RECORD))
        self.assertEqual(a.parse(result.stdout)['metadata']['vulnerabilities']['high'],1)


if __name__ == '__main__':
    unittest.main()
