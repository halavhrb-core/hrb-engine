import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import n8n as host


class LaunchTest(unittest.TestCase):
    def test_plan_offline(self):
        with patch.object(host,'run',side_effect=AssertionError):
            host.main(['--dry-run'])
        flows=host.workflows(host.FLOW.read_bytes())
        self.assertEqual([f['id'] for f in flows],host.IDS)
        self.assertEqual(sum(n['type'].endswith('.scheduleTrigger') for f in flows for n in f['nodes']),1)
        self.assertNotIn('https://hrb.it.com',json.dumps(flows))

    def test_wrong_hour_or_duplicate(self):
        flows=json.loads(host.FLOW.read_bytes())
        rule=flows[2]['nodes'][0]['parameters']['rule']['interval']
        for changed in ([dict(rule[0],triggerAtHour=8)], rule*2):
            flows[2]['nodes'][0]['parameters']['rule']['interval']=changed
            with self.assertRaisesRegex(host.Gate,'SCHEDULE'):
                host.workflows(json.dumps(flows).encode())

    def test_reject_off_host(self):
        flows=json.loads(host.FLOW.read_bytes())
        flows[2]['nodes'][2]['parameters']['url']='https://example.invalid'
        with self.assertRaisesRegex(host.Gate,'NONLOCAL'):
            host.workflows(json.dumps(flows).encode())

    def test_code_pinning(self):
        with self.assertRaisesRegex(host.Gate,'WORKFLOW_SHA256'):
            host.workflows(host.FLOW.read_bytes()+b' ')

    def test_token_separation(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            with self.assertRaisesRegex(host.Gate,'SEPARATE_TOKENS'):
                host.materialize(folder,{k:'1'*64 for k in host.AUTH.values()})
            old=os.umask(0o077)
            try:
                host.materialize(folder,{k:str(i)*64 for i,k in enumerate(host.AUTH.values())})
            finally:
                os.umask(old)
            f=folder/'credentials.json'
            self.assertEqual(stat.S_IMODE(f.stat().st_mode),0o600)
            self.assertEqual({i['id'] for i in json.loads(f.read_text())},set(host.AUTH))
            self.assertNotIn('Bearer ',(folder/'workflows.json').read_text())

    def test_units_isolated(self):
        for name in host.UNITS:
            unit=host.unit_text(name)
            for token in ['Nice=19','IOSchedulingClass=idle','IPAddressDeny=any','IPAddressAllow=localhost','Slice=hrb-autonomy-bg.slice']:
                self.assertIn(token,unit)
            self.assertNotIn('@RELEASE@',unit)

    def test_published_not_taken_on_trust(self):
        with patch.object(host,'inspect_db',return_value=([],True,True)), patch.object(host,'cli') as fake:
            with self.assertRaisesRegex(host.Gate,'N8N_PUBLICATION'):
                host.publish({},host.IDS)
            self.assertEqual(fake.call_count,2)

    def test_replay_no_duplicate_publish(self):
        with patch.object(host,'inspect_db',return_value=(sorted(host.IDS),True,True)), patch.object(host,'cli') as fake:
            host.publish({},host.IDS)
            fake.assert_not_called()

    def test_rollback_only_new_publications(self):
        with patch.object(host,'inspect_db',side_effect=[(sorted(host.IDS),True,True),([host.IDS[0]],True,True)]), patch.object(host,'cli') as fake:
            host.publish({},host.IDS[:1])
            fake.assert_called_once_with('unpublish:workflow','--id='+host.IDS[1])

    def test_shell_syntax(self):
        for f in ('n8n.sh','n8n-service.sh'):
            subprocess.run(['bash','-n',str(Path(__file__).parent/f)],check=True)


if __name__=='__main__':
    unittest.main()
