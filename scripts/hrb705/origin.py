"""HRB705 only. Bind an immutable TLS pair, then prove the live release independently."""
import argparse
import datetime as dt
import fcntl
import hashlib
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import signal
import shutil
import socket
import ssl
import stat
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'autonomy/host'))
from verify_origin import HOST, LOOPBACK, GuardError, bundle, release, require, run

STORE = Path('/etc/hrb/tls') / HOST
CLOUDFLARE = STORE.parent / 'cloudflare'
LINEAGE = 'hrb705-canonical'
SITE_BASE = Path('/etc/nginx')
ROUTES = ('/api/health', '/api/version', '/ready')
MODES = ('letsencrypt', 'cloudflare')
HEX = r'[0-9a-f]{64}'
ENV = {'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LC_ALL': 'C', 'HOME': '/root'}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def secure(path, *, private=False, directory=False):
    require(path.is_absolute() and path.resolve() == path, 'UNSAFE_PATH')
    st = path.stat()
    is_type = stat.S_ISDIR if directory else stat.S_ISREG
    require(is_type(st.st_mode) and st.st_uid == os.geteuid()
            and not st.st_mode & (0o077 if private else 0o022), 'UNSAFE_PERMISSIONS')
    for ancestor in path.parents:
        parent = ancestor.stat()
        require(parent.st_uid == os.geteuid() and not parent.st_mode & 0o022, 'UNSAFE_PARENT')
    return path


def sync_dir(path):
    fd = os.open(path, os.O_DIRECTORY | os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic(path, data, mode=0o600):
    if isinstance(data, dict):
        data = json.dumps(data, sort_keys=True).encode() + b'\n'
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
        temp = Path(output.name)
        try:
            output.write(data)
            output.flush()
            os.fchmod(output.fileno(), mode)
            os.fsync(output.fileno())
            os.replace(temp, path)
            sync_dir(path.parent)
        finally:
            temp.unlink(missing_ok=True)


def cert_pin(path):
    return digest(run('openssl', 'x509', '-in', path, '-outform', 'DER', code='INVALID_CERTIFICATE'))


def trust(mode):
    if mode == 'letsencrypt':
        return None
    require(mode == 'cloudflare', 'TLS_MODE')
    root = secure(CLOUDFLARE / 'origin-ca.pem')
    require(root.read_bytes().count(b'-----BEGIN CERTIFICATE-----') == 1 and
            cert_pin(root) == os.environ.get('HRB_ORIGIN_CA_SHA256'), 'CLOUDFLARE_CA_PIN')
    return root


def acme_email():
    email = os.getenv('HRB_ACME_EMAIL', '')
    require(re.fullmatch(r'[a-zA-Z0-9_.+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', email), 'ACME_EMAIL')
    return email


def acquire(mode):
    if mode == 'cloudflare':
        return CLOUDFLARE, trust(mode)
    require(mode == 'letsencrypt', 'TLS_MODE')
    email = acme_email()
    webroot = secure(Path(os.getenv('HRB_ACME_WEBROOT', '/var/www/letsencrypt')), directory=True)
    command = ['certbot', 'certonly', '--non-interactive', '--webroot', '--webroot-path', str(webroot),
               '--agree-tos', '--email', email, '--keep-until-expiring', '--cert-name', LINEAGE,
               '--server', 'https://acme-v02.api.letsencrypt.org/directory', '-d', HOST]
    subprocess.run(command, check=True, timeout=180, env=ENV, capture_output=True,
                   stdin=subprocess.DEVNULL)
    return Path('/etc/letsencrypt/live') / LINEAGE, None


def prepare(mode):
    source, ca = acquire(mode)
    with tempfile.TemporaryDirectory(prefix='staging-', dir=STORE) as work:
        return stage_pair(mode, source, ca, Path(work))


def stage_pair(mode, source, ca, staged):
    for file in ('fullchain.pem', 'privkey.pem'):
        src = (source / file).resolve(strict=True)
        if mode == 'letsencrypt':
            require(src.parent == Path('/etc/letsencrypt/archive') / LINEAGE, 'ACME_LINEAGE')
        else:
            require(src.parent == source, 'ORIGIN_PATH')
        secure(src, private=(file == 'privkey.pem'))
        atomic(staged / file, src.read_bytes())
    pin = bundle(STORE, staged.name, ca)
    # Pin the full chain as well. A replacement intermediate can have an unchanged leaf.
    target = STORE / ('tls-' + digest((staged / 'fullchain.pem').read_bytes()))
    if target.exists():
        require(bundle(STORE, target.name, ca) == pin, 'EXISTING_PIN_MISMATCH')
        return target, pin, ca
    os.replace(staged, target)
    sync_dir(STORE)
    return target, pin, ca


def bind(config, target):
    """Only change the exact-name HTTPS server. Refuse ambiguous or indirect TLS directives."""
    lines = config.decode().splitlines(keepends=True)
    candidates = []
    start = None
    depth = 0
    for i, raw in enumerate(lines):
        text = raw.split('#', 1)[0].strip()
        if not text:
            continue
        if start is None and re.fullmatch(r'server\s*\{', text):
            start = i
            depth = 1
            directives = []
            continue
        if start is None:
            continue
        if depth == 1:
            directives.append((i, text))
        depth += text.count('{') - text.count('}')
        require(depth >= 0, 'NGINX_BLOCK')
        if depth == 0:
            if any(re.fullmatch(r'server_name\s+hrb\.it\.com\s*;', d) for _, d in directives):
                if any(re.fullmatch(r'listen\s+(?:[^\s;]+:)?443\s+[^;]*\bssl\b[^;]*;', d)
                       for _, d in directives):
                    candidates.append(directives)
            start = None
    require(start is None and len(candidates) == 1, 'NGINX_UNIQUE_HRB_TLS_SITE')
    for key, file in [('ssl_certificate', 'fullchain.pem'), ('ssl_certificate_key', 'privkey.pem')]:
        found = [i for i, s in candidates[0] if re.fullmatch(key + r'\s+[^;]+;', s)]
        require(len(found) == 1, 'NGINX_UNIQUE_CERT_DIRECTIVE')
        i = found[0]
        lines[i] = re.sub(r'^(\s*' + key + r'\s+)[^;]+;', r'\g<1>' + str(target / file) + ';', lines[i])
    return ''.join(lines).encode()


def reload_site(site):
    run('nginx', '-t', code='NGINX_SYNTAX')
    if site is not None:
        config = run('nginx', '-T', code='NGINX_CONFIG')
        includes = re.findall(rb'^# configuration file (.+):$', config, flags=re.M)
        require(any(Path(os.fsdecode(name)).resolve() == site for name in includes), 'NGINX_SITE_NOT_LOADED')
    run('systemctl', 'reload', 'nginx', code='NGINX_RELOAD')


def context(ca):
    ctx = ssl.create_default_context(cafile=str(ca) if ca else None)
    ctx.hostname_checks_common_name = False
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def served(pin, ca, native=False):
    ctx = context(ca)
    deadline = time.monotonic() + (120 if native else 5)
    while True:
        try:
            with socket.create_connection((LOOPBACK, 443), timeout=2) as conn:
                with ctx.wrap_socket(conn, server_hostname=HOST) as tls:
                    actual = digest(tls.getpeercert(binary_form=True))
                    require(not pin or actual == pin, 'SERVED_CERTIFICATE')
                    cert = tls.getpeercert()
                    require(('DNS', HOST) in cert['subjectAltName'], 'SERVED_SAN')
                    require(ssl.cert_time_to_seconds(cert['notAfter']) > time.time() + 86400, 'TLS_EXPIRY')
                    return actual
        except (OSError, GuardError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1 if native else .25)


def docker(*args, data=b''):
    return subprocess.run(['docker', *args], check=True, timeout=25, input=data,
                          env=ENV, capture_output=True).stdout


def proxy_type():
    proxy = os.getenv('HRB_TLS_PROXY', 'auto')
    require(proxy in ('auto', 'caddy', 'nginx'), 'PROXY_TYPE')
    if proxy == 'auto':
        if shutil.which('docker', path=ENV['PATH']):
            names = docker('ps', '--format', '{{.Names}}').splitlines()
            if b'hrb_caddy' in names:
                return 'caddy'
        return 'nginx'
    return proxy


def layout(proxy, mode):
    if proxy == 'nginx':
        site = secure(Path(os.environ.get('HRB_NGINX_SITE', SITE_BASE / 'sites-available' / HOST)))
        require(site.is_relative_to(SITE_BASE), 'SITE_PATH')
        return site
    mounts = json.loads(docker('inspect', '--format', '{{json .Mounts}}', 'hrb_caddy'))
    sites = [Path(m['Source']) / ('Caddyfile' if m['Destination'] == '/etc/caddy' else '')
             for m in mounts if m['Type'] == 'bind' and m['Destination'] in
             ('/etc/caddy', '/etc/caddy/Caddyfile')]
    require(len(sites) == 1, 'CADDY_SITE_MOUNT')
    if mode == 'cloudflare':
        require(any(m['Type'] == 'bind' and m['Destination'] == '/etc/caddy/tls'
                    and m['Source'] == str(STORE) and m['RW'] is False for m in mounts), 'CADDY_TLS_MOUNT')
    return secure(sites[0])


def caddy_bind(config, target):
    """Keep unrelated sites and matchers intact. Only replace simple or owned TLS settings."""
    lines = config.decode().splitlines(keepends=True)
    positions = [i for i, line in enumerate(lines)
                 if re.fullmatch(r'(?:https://)?hrb\.it\.com\s*\{', line.split('#')[0].strip())]
    require(len(positions) == 1, 'CADDY_UNIQUE_HRB_SITE')
    first = positions[0] + 1
    depth, tls, marker = 1, [], False
    for i in range(first, len(lines)):
        line = lines[i].split('#', 1)[0].strip()
        if depth == 1 and re.match(r'^tls(?:\s|$)', line):
            require(not tls, 'CADDY_MULTIPLE_TLS')
            if lines[i].strip() == 'tls { # HRB705-ACME':
                marker = True
            else:
                require(re.fullmatch(r'tls\s+(?:[^\s{}]+@[^\s{}]+|/[^\s{}]+\s+/[^\s{}]+|internal)', line),
                        'CADDY_TLS_REVIEW')
            tls.append(i)
        elif marker:
            tls.append(i)
        depth += line.count('{') - line.count('}')
        if depth == 1 and marker:
            marker = False
        if depth == 0:
            break
        # Only repair the obsolete API upstream, never the media or n8n upstream.
        if re.fullmatch(r'reverse_proxy\s+/api/\*\s+[a-zA-Z0-9_.-]+:8001', line):
            lines[i] = lines[i].replace(':8001', ':3101', 1)
    require(depth == 0, 'CADDY_BLOCK')
    if target is None:
        binding = ('\ttls { # HRB705-ACME\n\t\tissuer acme {\n'
                   '\t\t\tdir https://acme-v02.api.letsencrypt.org/directory\n'
                   f'\t\t\temail {acme_email()}\n\t\t}}\n\t}}\n')
    else:
        prefix = '/etc/caddy/tls/' + target.name
        binding = f'\ttls {prefix}/fullchain.pem {prefix}/privkey.pem\n'
    for i in reversed(tls):
        lines.pop(i)
    lines.insert(first, binding)
    return ''.join(lines).encode()


def caddy(action, config):
    docker('exec', '-i', '-w', '/etc/caddy', 'hrb_caddy', 'caddy', action,
           '--config', '-', '--adapter', 'caddyfile', data=config)


def reload_proxy(proxy, site, config):
    if proxy == 'caddy':
        caddy('reload', config)
    else:
        reload_site(site)


def rollback(state, sha):
    journal = state / 'origin-change.json'
    if not journal.exists():
        return
    change = json.loads(journal.read_bytes())
    require(change['sha'] == sha, 'ROLLBACK_SHA')
    if change.get('rolled_back'):
        return
    atomic(state / 'origin-live.json', {'status': 'ROLLBACK_PENDING', 'sha': sha})
    site = layout(change['proxy'], change['provider'])
    require(str(site) == change['site'], 'SITE_PATH')
    old = (state / 'origin-before.conf').read_bytes()
    require(digest(old) == change['before'] and digest(site.read_bytes()) in
            {change['before'], change['after']}, 'ROLLBACK_DRIFT')
    if change['before'] != change['after']:
        atomic(site, old, change['mode'])
        reload_proxy(change['proxy'], None, old)
    change['rolled_back'] = True
    atomic(journal, change)
    atomic(state / 'origin-live.json', {'status': 'ROLLED_BACK', 'sha': sha})


def install(state, sha, mode):
    require(mode in MODES, 'TLS_MODE')
    proxy = proxy_type()
    site = layout(proxy, mode)
    journal = state / 'origin-change.json'
    require(not journal.exists(), 'REUSE_OF_RELEASE_JOURNAL')
    before = site.read_bytes()
    native = proxy == 'caddy' and mode == 'letsencrypt'
    binder = caddy_bind if proxy == 'caddy' else bind
    binder(before, None if native else STORE / 'validation')
    target, pin, ca = (None, None, None) if native else prepare(mode)
    after = binder(before, target)
    if proxy == 'caddy':
        caddy('validate', after)
    change = {'sha': sha, 'provider': mode, 'site': str(site), 'mode': site.stat().st_mode & 0o777,
              'proxy': proxy, 'bundle': target.name if target else None,
              'before': digest(before), 'after': digest(after)}
    atomic(state / 'origin-before.conf', before)
    require(site.read_bytes() == before, 'PROXY_CONCURRENT_EDIT')
    atomic(journal, change)
    try:
        if before != after:
            atomic(site, after, change['mode'])
            reload_proxy(proxy, site, after)
        change['certificate'] = served(pin, ca, native)
        atomic(journal, change)
    except BaseException:
        rollback(state, sha)
        raise
    return {'certificate': change['certificate'], 'changed': before != after,
            'provider': mode, 'proxy': proxy}


def request(address, port, route, ctx=None, pin=None, *, public=False):
    conn = http.client.HTTPConnection(address, port, timeout=3)
    try:
        conn.connect()
        if public:
            require(ipaddress.ip_address(conn.sock.getpeername()[0]).is_global, 'PUBLIC_ROUTE_REQUIRED')
        if ctx:
            conn.sock = ctx.wrap_socket(conn.sock, server_hostname=HOST)
            if pin:
                require(digest(conn.sock.getpeercert(binary_form=True)) == pin, 'SERVED_CERTIFICATE')
        conn.request('GET', route, headers={'Host': HOST, 'Accept': 'application/json',
                                            'Cache-Control': 'no-cache, no-store', 'Pragma': 'no-cache'})
        response = conn.getresponse()
        require(response.status == 200, 'HTTP_STATUS_' + str(response.status))
        body = response.read(65537)
        require(len(body) <= 65536, 'BODY_SIZE')
        def unique(pairs):
            obj = dict(pairs)
            require(len(obj) == len(pairs), 'DUPLICATE_JSON_FIELD')
            return obj
        value = json.loads(body, object_pairs_hook=unique)
        require(isinstance(value, dict), 'JSON_OBJECT')
        return value
    finally:
        conn.close()


def parity(sha, readers, expected_digest=None):
    results, checks = {}, {}
    for scope, reader in readers.items():
        data = {route: reader(route) for route in ROUTES}
        results[scope] = release(sha, data.__getitem__)
        checks[scope] = {p: {'status': 200, 'json_sha256': digest(json.dumps(
            data[p], sort_keys=True, separators=(',', ':')).encode())} for p in ROUTES}
        dependencies = data['/ready']['dependencies']
        require(len({dep['name'] for dep in dependencies}) == len(dependencies), 'DUPLICATE_READINESS')
        require(any(dep['name'] == 'maps_server' and dep['state'] == 'closed'
                    for dep in dependencies), 'MAPS_NOT_DEFERRED')
    require(set(results) == {'backend', 'origin', 'public'} and len(set(results.values())) == 1,
            'ASSET_PARITY')
    require(not expected_digest or expected_digest == results['backend'], 'BUILD_DIGEST')
    return {'checks': checks, 'assetDigest': results['backend'], 'routes': list(ROUTES), 'scopes': list(results),
            'successful_requests': len(results) * len(ROUTES)}


def probe(state, sha):
    # A failed repeat probe must invalidate any success left by an earlier attempt.
    live = state / 'origin-live.json'
    atomic(live, {'status': 'PENDING', 'sha': sha})
    expected = os.getenv('HRB_ASSET_DIGEST', '')
    require(re.fullmatch(HEX, expected), 'EXPECTED_BUILD_DIGEST')
    change = json.loads((state / 'origin-change.json').read_bytes())
    require(change['sha'] == sha and not change.get('rolled_back'), 'STALE_ORIGIN')
    require(digest(secure(Path(change['site'])).read_bytes()) == change['after'], 'NGINX_DRIFT')
    ca = trust(change['provider'])
    pin = bundle(STORE, change['bundle'], ca) if change['bundle'] else change['certificate']
    require(pin == change['certificate'], 'CERTIFICATE_DRIFT')
    local, public = context(ca), context(None)
    readers = {
        'backend': lambda p: request(LOOPBACK, 3101, p),
        'origin': lambda p: request(LOOPBACK, 443, p, local, pin),
        'public': lambda p: request(HOST, 443, p, public, public=True),
    }
    def timeout(*_):
        raise GuardError('RELEASE_TIMEOUT')
    signal.signal(signal.SIGALRM, timeout)
    signal.alarm(5)
    try:
        evidence = parity(sha, readers, expected)
    finally:
        signal.alarm(0)
    result = {**evidence, 'status': 'PASS', 'sha': sha, 'certificate': pin,
              'observed_at': dt.datetime.now(dt.timezone.utc).isoformat()}
    atomic(live, result)
    return result


def main():
    parser = argparse.ArgumentParser()
    modes = parser.add_mutually_exclusive_group(required=True)
    for mode in ('dry-run', 'apply', 'probe', 'rollback'):
        modes.add_argument('--' + mode, action='store_true')
    args = parser.parse_args()
    mode = os.getenv('HRB_TLS_MODE', 'letsencrypt')
    if args.dry_run:
        require(mode in MODES, 'TLS_MODE')
        require(os.getenv('HRB_TLS_PROXY', 'auto') in ('auto', 'nginx', 'caddy'), 'PROXY_TYPE')
        return {'status': 'DRY_RUN', 'host': HOST, 'provider': mode, 'routes': list(ROUTES),
                'probes': 0, 'network_calls': 0, 'writes': 0}
    require(os.geteuid() == 0 and socket.gethostname().split('.')[0].lower() == 'hrb705', 'HRB705_ONLY')
    sha = os.environ['HRB_SHA']
    require(re.fullmatch(r'[a-f0-9]{40}', sha), 'RELEASE_SHA')
    state = secure(Path(os.environ['HRB_STATE_DIR']), private=True, directory=True)
    STORE.mkdir(mode=0o700, parents=True, exist_ok=True)
    secure(STORE, directory=True)
    with (STORE / '.origin.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.probe:
            return probe(state, sha)
        if args.apply:
            return {'status': 'TLS_VERIFIED', 'sha': sha, **install(state, sha, mode)}
        rollback(state, sha)
        return {'status': 'ROLLED_BACK', 'sha': sha}


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as exc:
        print(json.dumps({'status': 'BLOCKED', 'reason': str(exc) if isinstance(exc, GuardError)
                          else type(exc).__name__}))
        sys.exit(1)
