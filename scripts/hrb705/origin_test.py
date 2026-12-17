"""No DNS, ACME, daemon or host writes. All TLS packets stay on loopback."""
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parent))
import origin as o

SHA = 'a' * 40
ASSET = 'b' * 64
NGINX = b"""server {
   listen 80;
   server_name hrb.it.com;
}
server {
   listen 443 ssl http2;
   server_name hrb.it.com;
   ssl_certificate /wrong/old;
   ssl_certificate_key /wrong/key;
   location /stream { proxy_pass http://127.0.0.1:9123; }
}
"""
CADDY = b"""hrb.it.com {
    tls /old/cert /old/key
    reverse_proxy /api/* host.docker.internal:8001
    reverse_proxy /n8n/* 10.0.0.2:8001
}
other.invalid {
    tls internal
}
"""


def documents():
    v = dict(service='hrb-engine', commit=SHA, canonicalHead=SHA, canonicalAligned=True, assetDigest=ASSET)
    return {'/api/version': v, '/api/health': {'ok': True, 'service': v['service']},
            '/ready': {'ready': True, 'release': dict(v), 'dependencies': [
                {'name': 'database', 'state': 'ok'}, {'name': 'release_identity', 'state': 'ok'},
                {'name': 'maps_server', 'state': 'closed'}]}}


def fixture(root, name):
    root.mkdir(mode=0o700)
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
                    '-nodes', '-keyout', root / 'privkey.pem', '-out', root / 'fullchain.pem',
                    '-days', '3', '-subj', '/CN=hrb.it.com', '-addext', 'subjectAltName=DNS:' + name],
                   capture_output=True, check=True)


class TestOrigin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.path = Path(cls.temp.name)
        cls.source = cls.path / 'new'
        fixture(cls.source, o.HOST)
        fixture(cls.path / 'old', 'expired.invalid')
        cls.cert = cls.source / 'fullchain.pem'
        shutil.copy(cls.cert, cls.source / 'origin-ca.pem')
        cls.pin = o.cert_pin(cls.cert)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.state = Path(tempfile.mkdtemp(dir=self.path))
        self.site = self.state / 'hrb.it.com'
        self.site.write_bytes(NGINX)
        self.env = patch.dict(os.environ, {'HRB_ORIGIN_CA_SHA256': self.pin, 'HRB_ACME_EMAIL': 'ops@example.invalid'})
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_dry_run_no_network_or_files(self):
        with patch.object(sys, 'argv', ['origin', '--dry-run']), patch.object(o, 'atomic', side_effect=AssertionError), \
                patch.object(o, 'docker', side_effect=AssertionError), patch('socket.getaddrinfo', side_effect=AssertionError):
            self.assertEqual(o.main()['network_calls'], 0)

    def test_reject_wrong_host_before_acme(self):
        with patch.object(sys, 'argv', ['origin', '--apply']), patch('socket.gethostname', return_value='sandbox'), \
                patch.object(o, 'acquire', side_effect=AssertionError):
            self.assertRaisesRegex(o.GuardError, 'HRB705_ONLY', o.main)

    def test_reject_name_and_untrusted_certificates(self):
        self.assertRaisesRegex(o.GuardError, 'TLS_SAN', o.bundle, self.path, 'old', self.cert)
        self.assertRaisesRegex(o.GuardError, 'TLS_CHAIN', o.bundle, self.path, 'new')

    def test_reject_mismatched_key(self):
        shutil.copy(self.cert, self.state / 'fullchain.pem')
        shutil.copy(self.path / 'old/privkey.pem', self.state / 'privkey.pem')
        self.assertRaisesRegex(o.GuardError, 'TLS_KEY_MISMATCH', o.bundle, self.path, self.state.name, self.cert)

    def test_cf_root_pin_and_repeat_immutable_copy(self):
        with patch.object(o, 'CLOUDFLARE', self.source), patch.object(o, 'STORE', self.state), \
                patch.object(o, 'secure', side_effect=lambda p, **_: p):
            first = o.prepare('cloudflare')
            self.assertEqual(first, o.prepare('cloudflare'))
            self.assertEqual(first[1], self.pin)
            self.assertEqual(len(list(self.state.glob('tls-*'))), 1)
            self.assertFalse(list(self.state.glob('staging-*')))
            os.environ['HRB_ORIGIN_CA_SHA256'] = '0' * 64
            self.assertRaisesRegex(o.GuardError, 'CLOUDFLARE_CA_PIN', o.prepare, 'cloudflare')

    def test_certbot_arguments_only(self):
        with patch.object(o, 'secure', return_value=self.state), patch('subprocess.run') as cmd:
            o.acquire('letsencrypt')
            args = cmd.call_args.args[0]
            self.assertEqual(args[-2:], ['-d', o.HOST])
            self.assertIn('--webroot', args)
            self.assertIn('--keep-until-expiring', args)

    def test_nginx_scope_and_ambiguous_rejection(self):
        target = Path('/etc/hrb/tls/hrb.it.com/fixture')
        out = o.bind(NGINX, target)
        self.assertEqual(out.count(str(target).encode()), 2)
        self.assertIn(b'proxy_pass http://127.0.0.1:9123;', out)
        self.assertEqual(o.bind(out, target), out)
        self.assertRaises(o.GuardError, o.bind, NGINX + NGINX, target)

    def test_caddy_acme_and_origin_rebinding(self):
        out = o.caddy_bind(CADDY, None)
        self.assertEqual(out, o.caddy_bind(out, None))
        self.assertIn(b'issuer acme', out)
        self.assertIn(b'reverse_proxy /api/* host.docker.internal:3101', out)
        self.assertIn(b'reverse_proxy /n8n/* 10.0.0.2:8001', out)
        self.assertIn(b'other.invalid {\n    tls internal', out)
        cf = o.caddy_bind(out, self.source)
        self.assertNotIn(b'issuer acme', cf)
        self.assertIn(b'/etc/caddy/tls/new/fullchain.pem', cf)
        self.assertRaises(o.GuardError, o.caddy_bind, CADDY + CADDY, self.source)
        self.assertRaises(o.GuardError, o.caddy_bind, CADDY.replace(b'tls /old/cert /old/key', b'tls {\nclient_auth\n}'), None)

    def test_caddy_validate_and_persist_before_reload(self):
        self.site.write_bytes(CADDY)
        events = []
        with patch.object(o, 'layout', return_value=self.site), patch.object(o, 'proxy_type', return_value='caddy'), \
                patch.object(o, 'served', return_value=self.pin), patch.object(o, 'caddy',
                    side_effect=lambda cmd, raw: events.append((cmd, self.site.read_bytes() == raw))):
            o.install(self.state, SHA, 'letsencrypt')
            self.assertEqual(events, [('validate', False), ('reload', True)])
            self.assertTrue((self.state / 'origin-change.json').exists())
            o.rollback(self.state, SHA)
            o.rollback(self.state, SHA)
            self.assertEqual(self.site.read_bytes(), CADDY)
            self.assertEqual(len(events), 3)

    def test_nginx_failure_restores_previous_file(self):
        with patch.object(o, 'layout', return_value=self.site), patch.object(o, 'proxy_type', return_value='nginx'), \
                patch.object(o, 'prepare', return_value=(self.source, self.pin, self.cert)), \
                patch.object(o, 'reload_site') as reload, patch.object(o, 'served', side_effect=o.GuardError('PIN')):
            self.assertRaisesRegex(o.GuardError, 'PIN', o.install, self.state, SHA, 'cloudflare')
            self.assertEqual(reload.call_count, 2)
            self.assertEqual(self.site.read_bytes(), NGINX)

    def test_drift_prevents_clobber(self):
        with patch.object(o, 'layout', return_value=self.site), patch.object(o, 'proxy_type', return_value='nginx'), \
                patch.object(o, 'prepare', return_value=(self.source, self.pin, self.cert)), \
                patch.object(o, 'reload_site'), patch.object(o, 'served', return_value=self.pin):
            o.install(self.state, SHA, 'cloudflare')
            self.site.write_bytes(b'unrelated owner edit')
            self.assertRaisesRegex(o.GuardError, 'ROLLBACK_DRIFT', o.rollback, self.state, SHA)
            self.assertEqual(self.site.read_bytes(), b'unrelated owner edit')

    def test_reject_bad_sha_digest_readiness(self):
        for key, value in [('assetDigest', 'd'*64), ('commit', 'c'*40), ('canonicalAligned', False)]:
            d = documents()
            d['/api/version'][key] = value
            readers = {scope: d.__getitem__ for scope in ('backend', 'public', 'origin')}
            self.assertRaises(o.GuardError, o.parity, SHA, readers, ASSET)
        d = documents()
        readers = {scope: d.__getitem__ for scope in ('backend', 'public', 'origin')}
        self.assertRaisesRegex(o.GuardError, 'BUILD_DIGEST', o.parity, SHA, readers, 'c' * 64)
        d['/ready']['dependencies'][0]['state'] = 'failed'
        self.assertRaisesRegex(o.GuardError, 'DEPENDENCIES', o.parity, SHA, readers, ASSET)

    def test_probe_rejects_missing_digest_and_expires_stale_pass(self):
        out = self.state / 'origin-live.json'
        out.write_text('{"status":"PASS"}')
        with patch.dict(os.environ, {'HRB_ASSET_DIGEST': ''}), patch.object(o, 'request', side_effect=AssertionError):
            self.assertRaisesRegex(o.GuardError, 'EXPECTED_BUILD_DIGEST', o.probe, self.state, SHA)
            self.assertEqual(json.loads(out.read_bytes())['status'], 'PENDING')

    def test_probe_records_matched_scope_and_build_only(self):
        journal = {'sha': SHA, 'certificate': self.pin, 'site': str(self.site),
                   'after': o.digest(NGINX), 'provider': 'letsencrypt', 'bundle': None}
        (self.state / 'origin-change.json').write_text(json.dumps(journal))
        with patch.dict(os.environ, {'HRB_ASSET_DIGEST': ASSET}), patch.object(o, 'secure', return_value=self.site), \
                patch.object(o, 'request', side_effect=lambda host, port, route, *a, **kw: documents()[route]):
            receipt = o.probe(self.state, SHA)
            self.assertEqual(receipt['status'], 'PASS')
            self.assertEqual(receipt['assetDigest'], ASSET)
            self.assertEqual(receipt['checks']['public']['/api/version']['status'], 200)
            self.assertEqual(json.loads((self.state / 'origin-live.json').read_bytes()), receipt)
            os.environ['HRB_ASSET_DIGEST'] = '0' * 64
            self.assertRaisesRegex(o.GuardError, 'BUILD_DIGEST', o.probe, self.state, SHA)

    def test_real_loopback_tls_three_routes_and_526(self):
        names = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                self.send_response(526 if self.path == '/error' else 200)
                self.end_headers()
                self.wfile.write(json.dumps(documents().get(self.path, {})).encode())

        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(self.cert, self.source / 'privkey.pem')
        tls.set_servername_callback(lambda s, name, ctx: names.append(name))
        with HTTPServer((o.LOOPBACK, 0), Handler) as server:
            server.socket = tls.wrap_socket(server.socket, server_side=True)
            thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .025})
            thread.start()
            try:
                def fetch(route):
                    return o.request(o.LOOPBACK, server.server_port, route, o.context(self.cert), self.pin)
                simulated = {scope: fetch for scope in ('backend', 'origin', 'public')}
                self.assertEqual(o.parity(SHA, simulated, ASSET)['successful_requests'], 9)
                self.assertEqual(names, [o.HOST] * 9)
                self.assertRaisesRegex(o.GuardError, 'HTTP_STATUS_526', fetch, '/error')
                self.assertRaisesRegex(o.GuardError, 'PUBLIC_ROUTE_REQUIRED', o.request, o.LOOPBACK,
                                       server.server_port, '/ready', o.context(self.cert), public=True)
            finally:
                server.shutdown()
                thread.join()


if __name__ == '__main__':
    unittest.main(verbosity=2)
