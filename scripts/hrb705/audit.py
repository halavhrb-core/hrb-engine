"""Lockfile evidence and an explicit single-install npm advisory capture on HRB705."""
import argparse
import base64
import datetime
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import http.client
import json
import os
from pathlib import Path
import re
import socket
import ssl
import stat
import subprocess
import sys
import tempfile
import threading
import time

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ci

ROOT = Path(__file__).resolve().parents[2]
RECORD = ROOT / 'docs/operations/evidence/hrb705/DEPS-R5.json'
ORIGIN = 'registry.npmjs.org'
FULL = '/-/npm/v1/security/audits'
BULK = '/-/npm/v1/security/advisories/bulk'
MAX = 32 << 20
DEFAULT = Path('/var/cache/hrb705-ci')
KINDS = ('dependencies', 'devDependencies', 'optionalDependencies')
LEVELS = ('info', 'low', 'moderate', 'high', 'critical')


def need(ok, code):
    if not ok:
        raise ValueError(code)


def unique(pairs):
    result = dict(pairs)
    need(len(pairs) == len(result), 'DUPLICATE_KEY')
    return result


def parse(payload):
    return json.loads(payload, object_pairs_hook=unique)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


class StrictLoader(getattr(yaml, 'CBaseLoader', yaml.BaseLoader)):
    def construct_mapping(self, node, deep=False):
        return unique([(self.construct_object(k, deep=True), self.construct_object(v, deep=True))
                       for k, v in node.value])


def inventory(root):
    """Reconcile all direct versions, overrides, snapshot edges, SRI and production closure."""
    manifest = parse((root/'package.json').read_bytes())
    lock = yaml.load((root/'pnpm-lock.yaml').read_bytes(), Loader=StrictLoader)
    need(lock['lockfileVersion'] == '9.0' and set(lock['importers']) == {'.'}, 'LOCK_LAYOUT')
    need(manifest['packageManager'].startswith('pnpm@10.4.1+') and
         manifest['pnpm']['overrides'] == lock.get('overrides', {}), 'MANAGER_OR_OVERRIDE_DRIFT')
    packages = lock['packages']
    graph = lock['snapshots']
    importer = lock['importers']['.']
    need(packages and set(packages) == {k.split('(')[0] for k in graph}, 'LOCK_GRAPH')
    for ref, metadata in packages.items():
        resolution = metadata['resolution']
        need(set(resolution) == {'integrity'}, 'NONREGISTRY_RESOLUTION')
        alg, encoded = resolution['integrity'].split('-', 1)
        need(alg == 'sha512' and len(base64.b64decode(encoded, validate=True)) == 64, 'SRI')
    def edges(node, types):
        result = []
        for kind in types:
            for name, data in node.get(kind, {}).items():
                ref = data['version'] if isinstance(data, dict) else data
                full = name + '@' + ref
                key = full if full in graph else ref
                need(key in graph, 'UNRESOLVED_EDGE')
                result.append(key)
        return result
    for snapshot in graph.values():
        edges(snapshot, ('dependencies', 'optionalDependencies'))
    direct = {}
    for kind in KINDS:
        entries = importer.get(kind, {})
        need({k: v['specifier'] for k,v in entries.items()} == manifest.get(kind, {}), 'DIRECT_DRIFT')
        direct[kind] = {name:row['version'].split('(')[0] for name,row in entries.items()}
    edges(importer, KINDS)
    todo = edges(importer, ('dependencies', 'optionalDependencies'))
    reached = set()
    while todo:
        ref = todo.pop()
        if ref not in reached:
            reached.add(ref)
            todo.extend(edges(graph[ref], ('dependencies', 'optionalDependencies')))
    prod = {name.split('(')[0] for name in reached}
    sri = {k: v['resolution']['integrity'] for k,v in packages.items()}
    production = {k:sri[k] for k in sorted(prod)}
    patches = yaml.load((root/'pnpm-workspace.yaml').read_bytes(),Loader=StrictLoader).get('patchedDependencies', {})
    files = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', ci.YAML]
    for name, path in patches.items():
        need(name in packages and re.fullmatch(r'patches/[\w@.+-]+\.patch',path) and
             (root/path).resolve().is_relative_to(root), 'PATCH_PATH')
        files.append(path)
    ci.jobs(root)
    details = {'format':'hrb705.dependencies.v1','files_sha256':{n:ci.digest(root/n) for n in files},
               'direct_versions':direct, 'package_manager':manifest['packageManager'],
               'package_count':len(packages), 'snapshot_count':len(graph),
               'sha512_entries':len(sri), 'sha512_index_sha256':digest(encode(sri)),
               'production_versions':len(prod), 'production_names':len({k.rsplit('@',1)[0] for k in prod}),
               'production_index_sha256':digest(encode(production)),
               'deprecated':sorted(k for k,v in packages.items() if v.get('deprecated')),
               'workflow_jobs':5, 'pnpm_lock_sha256':ci.digest(root/'pnpm-lock.yaml'),
               'manifest_sha256':ci.digest(root/'package.json'), 'lock_verified':True}
    return details, production


def check_query(payload, details, production):
    data = parse(payload)
    need(set(data['dependencies']) == {'.'}, 'PNPM_REQUEST_PROJECT')
    project = data['dependencies']['.']
    need(project['requires'] == details['direct_versions']['dependencies'], 'PNPM_DIRECT_SCOPE')
    found = {}
    pending = [project]
    while pending:
        for name, node in pending.pop().get('dependencies', {}).items():
            key = name + '@' + node['version']
            need(node['dev'] is False and key not in found, 'PNPM_REQUEST_DUPLICATE_OR_DEV')
            found[key] = node['integrity']
            pending.append(node)
    need(found == production, 'PROD_DEPENDENCY_DRIFT')


def capture(root, details, production):
    """Obtain the real pnpm POST body over an isolated loopback server. Never return a green fixture."""
    bodies = []
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            return
        def do_POST(self):
            self.connection.settimeout(5)
            n = int(self.headers.get('Content-Length','0'))
            if self.path == FULL and 0 < n <= MAX:
                bodies.append(self.rfile.read(n))
            self.send_error(503, 'Request fingerprint only')
    with tempfile.TemporaryDirectory() as td, HTTPServer(('127.0.0.1',0),Handler) as srv:
        for name in details['files_sha256']:
            if name != ci.YAML:
                target = Path(td)/name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes((root/name).read_bytes())
        env = dict(PATH=os.environ['PATH'], HOME=td, CI='true', npm_config_fetch_retries='0',
                   npm_config_manage_package_manager_versions='false', COREPACK_ENABLE_NETWORK='0',
                   npm_config_registry='http://127.0.0.1:%d/'%srv.server_port)
        opts = dict(stdin=subprocess.DEVNULL, capture_output=True, cwd=td, env=env, timeout=45)
        need(subprocess.run(['pnpm','--version'],**opts,check=True).stdout.strip()==b'10.4.1','PNPM_VERSION')
        thread = threading.Thread(target=srv.serve_forever, kwargs={'poll_interval':0.05}, daemon=True)
        thread.start()
        try:
            proc = subprocess.run(['pnpm','audit','--prod','--audit-level=high','--json'],**opts)
        finally:
            srv.shutdown()
            thread.join()
        need(proc.returncode != 0 and len(bodies)==1, 'PRODUCTION_QUERY_UNAVAILABLE')
    check_query(bodies[0], details, production)
    return bodies[0]


def record(root, target):
    details, production = inventory(root)
    body = capture(root, details, production)
    details.update(observed_unix=int(time.time()), request_sha256=digest(body), request_bytes=len(body),
                   approved=False, report=None, advisory_status='REQUIRES_PINNED_REGISTRY_RESPONSE',
                   cache_files=['audit.json','audit.sha256'], cache_max_age_seconds=86400,
                   ci_artifact='artifacts/pnpm-audit.json', approval_source='HTTPS '+ORIGIN+FULL)
    details['observed_utc'] = datetime.datetime.fromtimestamp(details['observed_unix'],
                                      datetime.timezone.utc).isoformat()
    target.write_text(json.dumps(details,indent=2,sort_keys=True)+'\n')
    return details


def check_record(root, target):
    listed = parse(target.read_bytes())
    details, production = inventory(root)
    need(all(listed.get(k)==v for k,v in details.items()) and listed['approved'] is False
         and listed['report'] is None and re.fullmatch('[0-9a-f]{64}',listed['request_sha256']),
         'INVENTORY_DRIFT')
    return listed, production


def post(path, body):
    need(path in (FULL,BULK),'REGISTRY_PATH')
    conn=http.client.HTTPSConnection(ORIGIN,443,context=ssl.create_default_context(),timeout=40)
    try:
        conn.request('POST',path,body,headers={'Content-Type':'application/json','Accept':'application/json'})
        resp=conn.getresponse()
        if path==FULL and resp.status in (404,410):
            return None
        need(resp.status==200 and resp.headers.get_content_type()=='application/json',
             'NPM_HTTPS_'+str(resp.status))
        data=resp.read(MAX+1)
        need(0<len(data)<=MAX,'REGISTRY_SIZE')
        parsed=parse(data)
        need(isinstance(parsed,dict) and 'error' not in parsed,'REGISTRY_FORMAT')
        return parsed
    finally:
        conn.close()


def bulk_query(production):
    query={}
    for key in sorted(production):
        name,version=key.rsplit('@',1)
        query.setdefault(name,[]).append(version)
    return encode(query)


def bulk_to_pnpm(production, advisories):
    """Use every finding for the queried production versions; never filter severity."""
    query=parse(bulk_query(production))
    need(set(advisories)<=set(query),'UNKNOWN_PACKAGE')
    findings={}
    counts={s:0 for s in LEVELS}
    for name,issues in advisories.items():
        need(isinstance(issues,list) and issues,'BAD_BULK_ENTRIES')
        for issue in issues:
            identifier=str(issue['id'])
            severity=issue['severity']
            need(identifier.isdigit() and identifier not in findings and severity in counts
                 and issue['vulnerable_versions'] and issue['title'],'BAD_BULK_ADVISORY')
            findings[identifier]=dict(issue,module_name=name,findings=[],queried_versions=query[name])
            counts[severity]+=1
    return {'metadata':{'vulnerabilities':counts,'totalDependencies':len(production)},
            'advisories':findings,'actions':[], 'muted':[]}


def host_only():
    need(os.geteuid()==0 and socket.gethostname().split('.')[0].lower()=='hrb705','HRB705_ONLY')


def initial(details, production, body):
    host_only()
    upstream = post(FULL,body)
    path = FULL
    if upstream is None:
        path = BULK
        upstream = post(path,bulk_query(production))
        report=bulk_to_pnpm(production,upstream)
    else:
        report=upstream
    return encode(dict(format='hrb705.advisory.v1', pnpm_lock_sha256=details['pnpm_lock_sha256'],
        manifest_sha256=details['manifest_sha256'], production_index_sha256=details['production_index_sha256'],
        request_sha256=digest(body), observed_unix=int(time.time()), report=report,
        source='https://'+ORIGIN+path, upstream_sha256=digest(encode(upstream)),
        **({'bulk':upstream} if path==BULK else {})))+b'\n'


def safe(p,folder=False):
    for f in [p,*p.parents]:
        info=f.lstat()
        check=stat.S_ISDIR if f!=p or folder else stat.S_ISREG
        need(check(info.st_mode) and info.st_uid==0 and not info.st_mode&0o022,'UNTRUSTED_CACHE')
    return p


def validate_packet(root,details,production,body,raw,pin):
    need(digest(body)==details['request_sha256'] and len(body)==details['request_bytes'],'AUDIT_REQUEST_DRIFT')
    check_query(body,details,production)
    report=ci.advisory(raw,pin,root/'pnpm-lock.yaml',body,time.time())
    obj=parse(raw)
    need(obj.get('format')=='hrb705.advisory.v1' and
         type(obj['observed_unix']) is int and
         all(obj[k]==details[k] for k in ('manifest_sha256','production_index_sha256')), 'SNAPSHOT_DRIFT')
    counts=report['metadata']['vulnerabilities']
    need(set(counts)<=set(LEVELS) and all(type(v) is int and v>=0 for v in counts.values())
         and all(counts.get(v['severity'],0)>0 for v in report['advisories'].values()),
         'BAD_AUDIT_COUNTS')
    if obj['source']=='https://'+ORIGIN+BULK:
        need(report==bulk_to_pnpm(production,obj['bulk']),'BULK_DRIFT')
        original=obj['bulk']
    else:
        need(obj['source']=='https://'+ORIGIN+FULL,'WRONG_ORIGIN')
        original=report
    need(obj['upstream_sha256']==digest(encode(original)),'RESPONSE_DRIFT')
    return obj,report


def prepare(root,cache,details,production,bootstrap):
    safe(cache,True)
    body=capture(root,details,production)
    need(digest(body)==details['request_sha256'] and len(body)==details['request_bytes'],'AUDIT_REQUEST_DRIFT')
    packet, pinfile = cache/'audit.json', cache/'audit.sha256'
    new=not (packet.exists() or pinfile.exists())
    if new:
        need(bootstrap,'PINNED_REGISTRY_RESPONSE_MISSING')
        raw=initial(details,production,body)
        pin=digest(raw)
    else:
        need(safe(packet).stat().st_size<=2*MAX+4096 and safe(pinfile).stat().st_size<=65,'CACHE_SIZE')
        raw,pin=packet.read_bytes(),pinfile.read_text().strip()
    obj,report=validate_packet(root,details,production,body,raw,pin)
    if new:
        # Immutable capture. No re-fetch on a stale or failed advisory.
        for path,content in ((packet,raw),(pinfile,pin.encode()+b'\n')):
            with path.open('xb') as f:
                f.write(content)
                f.flush()
                os.fsync(f.fileno())
                os.fchmod(f.fileno(),0o444)
    counts=report['metadata']['vulnerabilities']
    return dict(audit_sha256=pin,counts=counts,observed_unix=obj['observed_unix'],
                approved=not any(counts.values()) and not report['advisories'],
                high_critical=counts['high']+counts['critical'],network_requests=int(new)*(1+int('bulk' in obj)))


def main():
    ap=argparse.ArgumentParser()
    mode=ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--record',action='store_true')
    mode.add_argument('--verify',action='store_true')
    mode.add_argument('--prepare',action='store_true')
    ap.add_argument('--cache',type=Path,default=DEFAULT)
    ap.add_argument('--bootstrap',action='store_true')
    args=ap.parse_args()
    need(not args.bootstrap or args.prepare,'BOOTSTRAP_MODE')
    if args.bootstrap:
        host_only()
    if args.record:
        record(ROOT,RECORD)
    details,production=check_record(ROOT,RECORD)
    result=dict(lock_verified=True,lock=details['pnpm_lock_sha256'],inventory_sha256=ci.digest(RECORD),
                request_sha256=details['request_sha256'],packages=details['package_count'],
                production=len(production),approved=False,network_requests=0)
    if args.prepare:
        result.update(prepare(ROOT,args.cache,details,production,args.bootstrap))
    print(json.dumps(result,sort_keys=True))
    return int(args.prepare and not result['approved'])


if __name__=='__main__':
    try:
        sys.exit(main())
    except (ValueError,OSError,KeyError,TypeError,subprocess.SubprocessError,yaml.YAMLError,http.client.HTTPException) as e:
        error=str(e) if type(e) is ValueError and re.fullmatch('[A-Z0-9_]+',str(e)) else type(e).__name__
        print(json.dumps(dict(approved=False,error=error)),file=sys.stderr)
        sys.exit(65)
