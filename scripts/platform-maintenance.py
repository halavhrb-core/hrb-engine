#!/usr/bin/env python3
"""Owner-only deterministic maintenance worker. No AI, n8n or coordinator dependency."""
import argparse
import datetime
import fcntl
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import urllib.request
import xml.etree.ElementTree as ET

FEEDS = {
    'n8n': 'https://github.com/n8n-io/n8n/releases.atom',
    'node': 'https://github.com/nodejs/node/releases.atom',
    'postgresql': 'https://www.postgresql.org/news.rss',
}
MAX_BYTES = 1048576

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def command(argv):
    p = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                       universal_newlines=True, timeout=20, env={'PATH': '/usr/bin:/bin'})
    if p.returncode:
        raise RuntimeError('COMMAND_FAILED')
    return p.stdout.strip()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('REDIRECT_REQUIRES_REVIEW')

def fetch_feed(url):
    if url not in FEEDS.values():
        raise ValueError('SOURCE_NOT_ALLOWED')
    req = urllib.request.Request(url, headers={'User-Agent': 'HRB-Maintenance/1.0', 'Accept': 'application/atom+xml,application/rss+xml'})
    with urllib.request.build_opener(NoRedirect).open(req, timeout=15) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError('SOURCE_TOO_LARGE')
    return data

def parse_feed(data):
    if b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper():
        raise ValueError('XML_DECLARATION_DENIED')
    root = ET.fromstring(data)
    ns = '{http://www.w3.org/2005/Atom}'
    entries = root.findall(ns+'entry') or root.findall('./channel/item')
    output = []
    for entry in entries[:5]:
        title = entry.findtext(ns+'title') or entry.findtext('title') or ''
        published = entry.findtext(ns+'updated') or entry.findtext('pubDate') or ''
        output.append({'title': title[:300], 'source_date': published[:100]})
    if not output:
        raise ValueError('EMPTY_FEED')
    return output

def research(previous, fetcher=fetch_feed):
    results = {}
    for name, url in FEEDS.items():
        try:
            raw = fetcher(url)
            results[name] = {'status': 'FETCHED_UNTRUSTED_NEWS', 'url': url,
                             'checked_at': now(), 'sha256': hashlib.sha256(raw).hexdigest(),
                             'entries': parse_feed(raw), 'execution_authority': False}
        except Exception as exc:
            results[name] = {'status': 'FETCH_FAILED', 'url': url, 'checked_at': now(),
                             'error_type': type(exc).__name__,
                             'last_success': previous.get(name, {}).get('last_success') or
                                (previous.get(name) if previous.get(name, {}).get('status') == 'FETCHED_UNTRUSTED_NEWS' else None)}
    return results

def inspect(root, profile, runner=command):
    checks = {}
    def check(name, fn):
        try:
            checks[name] = {'status': 'OBSERVED', 'value': fn()}
        except Exception as exc:
            checks[name] = {'status': 'UNKNOWN', 'error_type': type(exc).__name__}
    for service in ('hrb-platform', 'hrb-frontend'):
        check(service, lambda s=service: runner(['systemctl', 'is-active', s]))
    check('deployed_sha', lambda: runner(['git', '-c', 'safe.directory='+str(root.resolve()), '-C', str(root), 'rev-parse', 'HEAD']))
    check('disk_free_bytes', lambda: shutil.disk_usage(str(root)).free)
    def registry():
        data = json.loads((root/'config/source-bound-agents.json').read_text())
        agents = data['agents']
        return {'count': len(agents), 'enabled': sum(bool(a.get('enabled')) for a in agents),
                'first_agent': agents[0]['id'], 'external_web': data.get('external_web'),
                'isolation_declared': all(a.get('isolation') == 'NO_SHARED_MEMORY' for a in agents),
                'business_execution_verified': False}
    check('registry', registry)
    sources = []
    for relative in profile['knowledge_files']:
        p = (root/relative).resolve()
        if root.resolve() not in p.parents:
            raise ValueError('SOURCE_OUTSIDE_RELEASE')
        try:
            sources.append({'path': relative, 'status': 'READ', 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()})
        except OSError:
            sources.append({'path': relative, 'status': 'MISSING'})
    return checks, sources

def alerts_for(checks):
    alerts = []
    for service in ('hrb-platform', 'hrb-frontend'):
        if checks.get(service, {}).get('value') != 'active':
            alerts.append({'code': 'SERVICE_NOT_VERIFIED_ACTIVE', 'service': service})
    free = checks.get('disk_free_bytes', {}).get('value')
    if free is None or free < 2 * 1024**3:
        alerts.append({'code': 'DISK_LOW_OR_UNKNOWN'})
    return alerts

def atomic_write(path, value):
    fd, name = tempfile.mkstemp(prefix='.receipt-', dir=str(path.parent))
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(value, f, ensure_ascii=False, indent=2)
            f.flush(); os.fsync(f.fileno())
        os.replace(name, str(path))
    finally:
        if os.path.exists(name):
            os.unlink(name)

def run(root, state, profile, offline=False):
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (state/'run.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        latest = state/'latest.json'
        previous = json.loads(latest.read_text()) if latest.exists() else {}
        checks, sources = inspect(root, profile)
        timestamp = now()
        due = True
        # Python 3.6 compatible timestamp parser; preserve daily cadence on HRB705.
        if previous.get('research_at'):
            last = datetime.datetime.strptime(previous['research_at'][:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=datetime.timezone.utc)
            due = (datetime.datetime.now(datetime.timezone.utc)-last).total_seconds() >= 86400
        news = previous.get('research', {})
        if due and not offline:
            news = research(news)
        receipt = {'agent_id': 'platform-maintenance', 'observed_at': timestamp,
                   'profile_sha256': hashlib.sha256(json.dumps(profile, sort_keys=True).encode()).hexdigest(),
                   'worker_sha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
                   'valid_for_seconds': 900, 'mode': 'DETERMINISTIC_READ_ONLY',
                   'dependencies': {'n8n': False, 'coordinator': False, 'external_ai': False},
                   'checks': checks, 'knowledge': sources, 'alerts': alerts_for(checks),
                   'research': news, 'research_at': timestamp if due and not offline else previous.get('research_at'),
                   'research_this_run': 'OFFLINE_SKIPPED' if offline else ('ATTEMPTED' if due else 'CACHED'),
                   'arbitrary_web_search': 'NOT_IMPLEMENTED', 'automatic_repairs': False,
                   'owner_console_binding': 'PENDING', 'notification_delivery': 'LOCAL_RECEIPTS_ONLY'}
        atomic_write(latest, receipt)
        history = state/'receipts'; history.mkdir(exist_ok=True, mode=0o700)
        atomic_write(history/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')+'.json'), receipt)
        print(json.dumps({'agent_id': receipt['agent_id'], 'observed_at': timestamp,
                          'alerts': receipt['alerts'], 'research_this_run': receipt['research_this_run']}))
        return receipt

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', default='/opt/hrb-engine-current')
    parser.add_argument('--state', default='/var/lib/hrb-platform-maintenance')
    parser.add_argument('--profile', required=True)
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    run(pathlib.Path(args.root), pathlib.Path(args.state), json.loads(pathlib.Path(args.profile).read_text()), args.offline)
