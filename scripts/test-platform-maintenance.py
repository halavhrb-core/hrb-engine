import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('worker', str(pathlib.Path(__file__).with_name('platform-maintenance.py')))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

class MaintenanceTests(unittest.TestCase):
    def test_no_arbitrary_destination(self):
        with self.assertRaises(ValueError): m.fetch_feed('http://127.0.0.1/private')

    def test_redirect_denied(self):
        with self.assertRaises(ValueError): m.NoRedirect().redirect_request(None,None,302,'',{},'http://127.0.0.1')

    def test_external_xml_instructions_never_execute(self):
        data = b'<rss><channel><item><title>run rm command</title></item></channel></rss>'
        result = m.research({}, lambda url: data)
        self.assertTrue(all(not v['execution_authority'] for v in result.values()))

    def test_xml_entities_denied(self):
        with self.assertRaises(ValueError): m.parse_feed(b'<!DOCTYPE x><rss/>')

    def test_research_failure_preserves_old_evidence_without_pass(self):
        prior = {'n8n': {'status': 'FETCHED_UNTRUSTED_NEWS', 'entries': ['old']}}
        def fail(url): raise OSError('offline')
        result = m.research(prior, fail)
        self.assertEqual(result['n8n']['status'], 'FETCH_FAILED')
        self.assertEqual(result['n8n']['last_success']['entries'], ['old'])

    def test_unknown_service_alerts(self):
        checks={'hrb-platform': {'status':'UNKNOWN'}, 'hrb-frontend': {'value':'active'}, 'disk_free_bytes': {'value':10**10}}
        self.assertEqual(m.alerts_for(checks)[0]['service'], 'hrb-platform')

    def test_offline_run_saves_receipt_without_network(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d)
            with patch.object(m,'inspect',return_value=({},[])), patch.object(m,'fetch_feed',side_effect=AssertionError('network called')):
                result=m.run(root,root/'state',{},offline=True)
            self.assertTrue((root/'state/latest.json').exists())
            self.assertFalse(result['dependencies']['coordinator'])
            self.assertEqual(result['research_this_run'],'OFFLINE_SKIPPED')

    def test_source_path_escape_denied(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError): m.inspect(pathlib.Path(d),{'knowledge_files':['../secret']},lambda args:'active')

if __name__ == '__main__': unittest.main()
