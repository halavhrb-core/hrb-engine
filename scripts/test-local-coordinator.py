"""Offline adversarial checks for the daily coordinator contract."""
import copy
import datetime
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('hrb_coordinator', ROOT / 'scripts/hrb-coordinator.py')
co = importlib.util.module_from_spec(spec)
spec.loader.exec_module(co)
IDS = {a['id'] for a in json.loads((ROOT / 'config/source-bound-agents.json').read_text())['agents']
       if a.get('enabled') and a.get('private_owner_only')}
BUILD = 'f' * 64
DAY = datetime.datetime.now(co.ZoneInfo('Asia/Riyadh')).date().isoformat()


def sample(tenant='lab-a', lab=True):
    results, receipts = [], []
    for n, agent in enumerate(sorted(IDS)):
        rid = 'daily-' + DAY + '-' + agent
        identity = dict(agent_id=agent, request_id=rid, execution_id='execution-' + str(n))
        children, outputs = [], []
        for i in range(29):
            value = {'amount': i * 2, 'name': 'حقل'}
            outputs.append([value] if agent == 'homepage' else value)
            children.append(dict(status='SUCCEEDED', agent_id=agent, operation_id=co.sha_json([tenant,rid,agent,i]),
                                 input_sha256=co.sha_json([agent,i]), output_sha256=co.sha_json(outputs[-1]),
                                 knowledge_sha256=co.sha_json(agent), source_sha256=co.sha_json([tenant,agent])))
        receipt = dict(identity, final=True, scope='LOCAL_COMPUTATION', external_calls=0,
                       synthetic=lab, build=BUILD, children=children)
        results.append(dict(identity, status='SUCCEEDED', answer_status='ANSWERABLE', receipt=receipt,
                            answer=json.dumps(outputs, separators=(',', ':'), ensure_ascii=False)))
        receipts.append(identity)
    summary = dict(status='SUCCEEDED', count=29, operations=841, day=DAY, build=BUILD, receipts=receipts)
    return dict(summary=summary, results=results, day=DAY, build=BUILD,
                mode='ISOLATED_SYNTHETIC' if lab else 'AUTHORIZED_LOCAL')


class Daily(unittest.TestCase):
    def verify(self, report):
        return co.check_daily(report, BUILD, DAY, 'lab-a', True, IDS)

    def test_verified_lab_and_authorized_local(self):
        for lab, tenant in [(True, 'lab-a'), (False, 'test-only')]:
            proof = co.check_daily(sample(tenant, lab), BUILD, DAY, tenant, lab, IDS)
            self.assertEqual((proof['count'], proof['operations']), (29, 841))
            self.assertTrue(proof['business_execution'])
            self.assertEqual(proof['live_business_execution'], not lab)
            self.assertEqual(proof['external_calls'], 0)
            self.assertNotIn('answer', json.dumps(proof))

    def test_tampered_response_denied(self):
        report = sample()
        first = ('results', 0)
        proof = (*first, 'receipt')
        child = (*proof, 'children', 0)
        mutations = [
            (('day',), '2001-01-01'), (('mode',), 'AUTHORIZED_LOCAL'), (('build',), '1'*64),
            (('results',), report['results'][:-1]), (('summary', 'operations'), 840),
            ((*first,'request_id'), 'forged'), ((*first,'agent_id'), 'other'), ((*first,'execution_id'), ''),
            ((*first,'answer'), '[]'), ((*first,'answer_status'), 'ROUTED'), ((*first,'status'), 'FAILED'),
            ((*proof,'execution_id'), 'other'), ((*proof,'final'), False), ((*proof,'external_calls'), 1),
            ((*proof,'scope'), 'OTHER'), ((*proof,'synthetic'),False), ((*proof,'build'), '2'*64),
            ((*proof,'children'), []), ((*child,'status'), 'FAILED'), ((*child,'operation_id'), 'f'*64),
            ((*child,'input_sha256'), 'invalid'), ((*child,'knowledge_sha256'), ''),
            ((*child,'output_sha256'), '3'*64), ((*child,'source_sha256'), '4'*64),
        ]
        for path, change in mutations:
            with self.subTest(path=path):
                candidate = copy.deepcopy(report)
                owner = candidate
                for key in path[:-1]:
                    owner = owner[key]
                owner[path[-1]] = change
                with self.assertRaises(ValueError):
                    self.verify(candidate)

    def test_duplicate_replay_and_tenant_denied(self):
        r = sample()
        for key in ('agent_id', 'request_id', 'execution_id'):
            candidate = copy.deepcopy(r)
            for row in [candidate['results'][1], candidate['results'][1]['receipt'], candidate['summary']['receipts'][1]]:
                row[key] = r['results'][0][key]
            with self.assertRaises(ValueError):
                self.verify(candidate)
        for key in ('operation_id', 'input_sha256'):
            candidate = copy.deepcopy(r)
            current = candidate['results'][0]['receipt']['children']
            current[1][key] = current[0][key]
            with self.assertRaises(ValueError):
                self.verify(candidate)
        with self.assertRaises(ValueError):
            self.verify(sample('lab-foreign'))

    @patch.object(co.http.client, 'HTTPConnection')
    def test_loopback_only_no_redirects(self, factory):
        connection = factory.return_value
        response = connection.getresponse.return_value
        response.status = 302
        token = 'x' * 32
        with self.assertRaises(ValueError):
            co.request_daily(token)
        factory.assert_called_once_with('127.0.0.1', 18122, timeout=225)
        args = connection.request.call_args.args
        self.assertEqual(args[:3], ('POST','/v1/daily',b'{}'))
        self.assertEqual(args[3]['Authorization'], 'Bearer ' + token)
        connection.close.assert_called_once()
        response.status = 200
        response.getheader.return_value = 'application/json'
        response.read.return_value = b'{}'
        with self.assertRaises(ValueError):
            self.verify(co.request_daily(token))

    @patch.object(co.http.client, 'HTTPConnection')
    def test_missing_or_malformed_token(self, factory):
        for token in ('', 'x'*31, 'x'*40+'\n'):
            with self.assertRaises(ValueError):
                co.request_daily(token)
        factory.assert_not_called()

    @patch.dict(os.environ, {'HRB_LAB':'1','HRB_LOCAL_TENANT':'lab-a','HRB_LOCAL_TOKEN':'x'*32})
    @patch.object(co, 'local_build', return_value=BUILD)
    @patch.object(co, 'request_daily')
    def test_durable_once_daily_state_and_tamper(self, request, build):
        with tempfile.TemporaryDirectory() as d:
            state = pathlib.Path(d)
            request.return_value = sample()
            first = co.local_batch(ROOT, state)
            self.assertTrue(first['business_execution'])
            self.assertFalse(first['replay'])
            self.assertEqual(co.local_batch(ROOT, state)['dispatched_this_run'], 0)
            path, = list((state / 'receipts').glob('daily-*.json'))
            self.assertNotIn('x'*32, path.read_text())
            original = json.loads(path.read_text())
            original['operations'] = 42
            path.write_text(json.dumps(original))
            with self.assertRaises(ValueError):
                co.local_batch(ROOT, state)
            request.assert_called_once()
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)


if __name__ == '__main__':
    unittest.main()
