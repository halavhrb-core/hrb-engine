#!/usr/bin/env python3
"""Local owner coordinator: bounded planning, source auditing and approved local execution."""
import argparse
import datetime
import fcntl
import hashlib
import http.client
import subprocess
from zoneinfo import ZoneInfo
import json
import os
import pathlib
import re
import tempfile
import time
import urllib.request

from hrb_workspace import validate_workspace, validate_workspace_links

MODEL_URL = 'http://127.0.0.1:18121/v1/chat/completions'

def stamp():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def atomic(path, data):
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix='.state-')
    try:
        with os.fdopen(fd,'w') as f:
            json.dump(data,f,ensure_ascii=False,indent=2);f.flush();os.fsync(f.fileno())
        os.replace(tmp,str(path))
    finally:
        if os.path.exists(tmp):os.unlink(tmp)

def validate_plan(value, allowed):
    if not isinstance(value,dict) or set(value) != {'agent_id','reason','knowledge','instruction','interval_hours'}:
        raise ValueError('INVALID_PLAN_FIELDS')
    if value['agent_id'] not in allowed or value['agent_id']=='coordinator':raise ValueError('UNKNOWN_AGENT')
    if type(value['interval_hours']) is not int or not 1<=value['interval_hours']<=24:raise ValueError('INVALID_SCHEDULE')
    for key in ('reason','instruction'):
        if not isinstance(value[key],str) or not 3<=len(value[key])<=1600:raise ValueError('INVALID_TEXT')
    if not isinstance(value['knowledge'],list) or not 1<=len(value['knowledge'])<=5:raise ValueError('INVALID_KNOWLEDGE')
    if any(not isinstance(x,str) or not 2<=len(x)<=300 for x in value['knowledge']):raise ValueError('INVALID_KNOWLEDGE')
    if len(set(x.strip() for x in value['knowledge'])) != len(value['knowledge']):raise ValueError('DUPLICATE_KNOWLEDGE')
    return value

def model_plan(agent, observation):
    prompt={'agent_id':agent['id'],'domain':agent['domain'],'source_status':observation['status']}
    body={'model':'hrb-local-coordinator','temperature':0.2,'max_tokens':160,
          'chat_template_kwargs':{'enable_thinking':False},
          'messages':[{'role':'system','content':'HRB read-only planner. Return only JSON with agent_id, reason (3 Arabic words), instruction (3 Arabic words), knowledge (one Arabic title in an array), interval_hours (integer 1-24). Never execute or grant permissions. /no_think'},
                      {'role':'user','content':json.dumps(prompt,ensure_ascii=False)}]}
    req=urllib.request.Request(MODEL_URL,data=json.dumps(body).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=240) as response:
        raw=response.read(65537)
    if len(raw)>65536:raise ValueError('MODEL_RESPONSE_TOO_LARGE')
    parsed=json.loads(raw)
    content=parsed['choices'][0]['message']['content']
    plan=validate_plan(json.loads(content),[agent['id']])
    return plan, {'model':parsed.get('model'),'usage':parsed.get('usage'),
                  'endpoint':'LOOPBACK_ONLY','observed_at':stamp(),
                  'request_sha256':hashlib.sha256(json.dumps(body,sort_keys=True).encode()).hexdigest()}

def audit(agent, governance, root):
    if agent.get('tenant_only'):
        return {'status':'TENANT_CONTEXT_REQUIRED','sources':[],'business_execution':False,'observed_at':stamp()}
    rows=[]
    for source in governance['canonical_sources']:
        if not set(source.get('tags',[])).intersection(agent.get('source_tags',[])):continue
        path=(root/source['path']).resolve()
        row={'source_id':source['id'],'path':source['path']}
        if any(part.startswith('.env') or re.search(r'(secret|credential|private.?key)', part, re.I) for part in pathlib.Path(source['path']).parts):
            row['status']='SENSITIVE_PATH_DENIED'
        elif root.resolve() not in path.parents:
            row['status']='PATH_DENIED'
        elif not path.is_file():row['status']='MISSING'
        elif path.stat().st_size>4*1024*1024:row['status']='TOO_LARGE'
        else:
            row.update(status='PRESENT_NOT_SEMANTICALLY_VALIDATED',sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        rows.append(row)
    status='SOURCE_INVENTORY_AVAILABLE' if rows and all(x['status']=='PRESENT_NOT_SEMANTICALLY_VALIDATED' for x in rows) else 'KNOWLEDGE_GAPS'
    return {'status':status,'sources':rows,'business_execution':False,'observed_at':stamp()}

def run(root,state,offline=False,planner=model_plan,audit_all=False):
    state.mkdir(parents=True,exist_ok=True,mode=0o700)
    with (state/'run.lock').open('w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        registry=json.loads((root/'config/source-bound-agents.json').read_text())
        governance=json.loads((root/'config/source-governance.json').read_text())
        workspace=json.loads((root/'config/orchestration-workspace.json').read_text())
        workspace_receipt=validate_workspace(workspace,registry)
        workspace_receipt['links']=validate_workspace_links(workspace,root)
        active_specialists={item['agent_id'] for item in workspace['specialists']}
        agents=[a for a in registry['agents'] if a.get('enabled') and a['id'] in active_specialists]
        ids=[a['id'] for a in agents]
        if len(ids)!=len(set(ids)):raise ValueError('DUPLICATE_AGENT')
        p=state/'state.json';previous=json.loads(p.read_text()) if p.exists() else {}
        schedules={k:v for k,v in previous.get('schedules',{}).items() if k in ids}
        observations={k:v for k,v in previous.get('observations',{}).items() if k in ids}
        proposals={k:v for k,v in previous.get('proposals',{}).items() if k in ids}
        receipts=[];clock=time.time()
        for a in agents:
            schedule=schedules.setdefault(a['id'],{'interval_hours':24,'next_due':0,'tool':'audit_registered_sources'})
            if audit_all or clock>=schedule['next_due']:
                result=audit(a,governance,root);observations[a['id']]=result
                receipts.append({'agent_id':a['id'],'task':'audit_registered_sources','result':result,'completed_at':stamp()})
                schedule['next_due']=clock+schedule['interval_hours']*3600
        # Least recently planned first; once every agent has a plan, reassess after 24h.
        maintenance={'status':'UNAVAILABLE'}
        try:
            maintenance_file=pathlib.Path('/var/lib/hrb-platform-maintenance/latest.json')
            maintenance_data=json.loads(maintenance_file.read_text())
            maintenance={'status':'FRESH' if clock-maintenance_file.stat().st_mtime<900 else 'STALE',
                         'observed_at':maintenance_data.get('observed_at'),
                         'alerts':maintenance_data.get('alerts',[]),
                         'official_news':{k:v.get('entries',[])[:1] for k,v in maintenance_data.get('research',{}).items() if v.get('status')=='FETCHED_UNTRUSTED_NEWS'}}
        except (OSError,ValueError):pass
        candidates=sorted(agents,key=lambda a:proposals.get(a['id'],{}).get('planned_epoch',0))
        candidate=candidates[0] if candidates else None
        model_status='OFFLINE_SKIPPED' if offline else 'NOT_DUE'
        if candidate and not offline and clock-proposals.get(candidate['id'],{}).get('planned_epoch',0)>=86400:
            try:
                context=dict(observations[candidate['id']])
                if candidate['id']=='platform-maintenance':context['maintenance_context']=maintenance
                plan,proof=planner(candidate,context);validate_plan(plan,ids)
                if plan['agent_id']!=candidate['id']:raise ValueError('AGENT_SCOPE_MISMATCH')
                old=proposals.get(candidate['id'],{})
                proposals[candidate['id']]={'plan':plan,'proof':proof,'version':old.get('version',0)+1,'planned_epoch':clock,'status':'MODEL_PROPOSAL_NOT_BUSINESS_EXECUTION'}
                schedules[candidate['id']]['interval_hours']=plan['interval_hours']
                schedules[candidate['id']]['next_due']=min(schedules[candidate['id']]['next_due'],clock+plan['interval_hours']*3600)
                model_status='VERIFIED_LOCAL_RESPONSE'
            except Exception as exc:
                model_status='UNAVAILABLE_OR_INVALID:'+type(exc).__name__
        data={'agent_id':'coordinator','observed_at':stamp(),'worker_sha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
              'registry_sha256':hashlib.sha256((root/'config/source-bound-agents.json').read_bytes()).hexdigest(),
              'workspace':workspace_receipt,
              'specialist_count':len(agents),'maintenance_context':maintenance,'model_status':model_status,'model_candidate':candidate['id'] if candidate else None,
              'schedules':schedules,'observations':observations,'proposals':proposals,
              'dispatched_this_run':len(receipts),'automatic_tool_scope':['audit_registered_sources'],
              'audit_every_controller_cycle':audit_all,'business_execution':False,'owner_ui_binding':'PENDING','n8n_dependency':False,'external_ai_dependency':False}
        atomic(p,data); history=state/'receipts';history.mkdir(exist_ok=True,mode=0o700)
        atomic(history/(datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%f')+'.json'),{'observed_at':stamp(),'model_status':model_status,'receipts':receipts})
        print(json.dumps({'specialist_count':len(agents),'model_status':model_status,'planned_profiles':len(proposals),'dispatched_this_run':len(receipts)}))
        return data

# The coordinator accepts no destination, operation, permission or data from the
# CLI. The worker resolves exactly one approved batch for the configured tenant.
def require(ok, code):
    if not ok:
        raise ValueError(code)


def sha_json(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def local_build(root):
    # Use the same manifest as the installed worker, never trust a digest sent
    # only by the endpoint. Importing run.mjs neither connects to PG nor binds a port.
    result = subprocess.run(
        ['node', '--input-type=module', '-e', "import {build} from './autonomy/run.mjs'; console.log(build)"],
        cwd=root, capture_output=True, timeout=15, env={'PATH': os.environ.get('PATH', os.defpath)})
    digest = result.stdout.strip().decode('ascii')
    require(result.returncode == 0 and re.fullmatch('[0-9a-f]{64}', digest), 'BUILD_UNAVAILABLE')
    return digest


def request_daily(token):
    require(re.fullmatch('[!-~]{32,1024}', token), 'INVALID_LOCAL_TOKEN')
    conn = http.client.HTTPConnection('127.0.0.1', 18122, timeout=225)
    try:
        conn.request('POST', '/v1/daily', b'{}', {
            'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json',
            'Accept': 'application/json', 'Connection': 'close'})
        reply = conn.getresponse()
        require(reply.status == 200 and reply.getheader('Content-Type', '').split(';')[0].strip().lower()
                == 'application/json', 'LOCAL_ENDPOINT_REJECTED')
        limit = 32 * 1024 * 1024
        payload = reply.read(limit + 1)
        require(len(payload) <= limit, 'LOCAL_RESPONSE_LIMIT')
        return json.loads(payload)
    finally:
        conn.close()


def check_daily(report, expected_build, day, tenant, lab, ids):
    mode = 'ISOLATED_SYNTHETIC' if lab else 'AUTHORIZED_LOCAL'
    require(isinstance(report, dict) and report.get('mode') == mode and
            report.get('build') == expected_build and report.get('day') == day, 'BATCH_SCOPE_MISMATCH')
    results = report.get('results')
    require(isinstance(results, list) and len(results) == len(ids) == 29, 'INCOMPLETE_BATCH')
    seen, executions, operations = set(), set(), set()
    receipts = []
    decoder = json.JSONDecoder()
    for result in results:
        agent = result.get('agent_id')
        require(agent in ids and agent not in seen, 'UNEXPECTED_AGENT')
        seen.add(agent)
        request_id = 'daily-' + day + '-' + agent
        execution_id = result.get('execution_id')
        require(isinstance(execution_id, str) and re.fullmatch('[A-Za-z0-9:_.-]{1,160}', execution_id)
                and execution_id not in executions, 'INVALID_EXECUTION')
        executions.add(execution_id)
        identity = dict(agent_id=agent, request_id=request_id, execution_id=execution_id)
        proof = result.get('receipt')
        require(isinstance(proof, dict) and all(result.get(k) == proof.get(k) == v for k, v in identity.items())
                and result.get('answer_status') == 'ANSWERABLE' and result.get('status') == 'SUCCEEDED'
                and proof.get('final') is True and proof.get('scope') == 'LOCAL_COMPUTATION'
                and proof.get('synthetic') is lab and proof.get('build') == expected_build
                and type(proof.get('external_calls')) is int and proof['external_calls'] == 0, 'INVALID_RECEIPT')
        children = proof.get('children')
        require(isinstance(children, list) and len(children) == 29, 'INCOMPLETE_OPERATIONS')
        answer = result.get('answer')
        require(isinstance(answer, str) and answer.startswith('['), 'INVALID_ANSWER')
        pos, inputs = 1, set()
        for index, child in enumerate(children):
            key = sha_json([tenant, request_id, agent, index])
            require(key == child.get('operation_id') and key not in operations and
                    child.get('agent_id') == agent and child.get('status') == 'SUCCEEDED', 'INVALID_OPERATION')
            operations.add(key)
            for name in ('input_sha256', 'output_sha256', 'knowledge_sha256', 'source_sha256'):
                digest = child.get(name)
                require(isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest), 'INVALID_EVIDENCE')
            require(child['source_sha256'] == children[0]['source_sha256'] and child['input_sha256'] not in inputs,
                    'SOURCE_DRIFT_OR_DUPLICATE')
            inputs.add(child['input_sha256'])
            # Hash the exact JSON emitted by JS, retaining its number formatting.
            item, end = decoder.raw_decode(answer, pos)
            require(isinstance(item, (dict, list)) and hashlib.sha256(answer[pos:end].encode()).hexdigest()
                    == child['output_sha256'] and answer[end:end+1] == (']' if index == 28 else ','),
                    'ANSWER_DIGEST_MISMATCH')
            pos = end + 1
        require(pos == len(answer), 'UNEXPECTED_ANSWER_SUFFIX')
        receipts.append(identity)
    require(len(operations) == 841 and report.get('summary') == dict(
        status='SUCCEEDED', day=day, build=expected_build, count=29, operations=841, receipts=receipts),
        'INVALID_SUMMARY')
    return dict(report['summary'], mode=mode, synthetic=lab, business_execution=True,
                live_business_execution=not lab, external_calls=0, scope='LOCAL_COMPUTATION',
                evidence_sha256=sha_json(report), operations_sha256=sha_json(sorted(operations)))


def local_batch(root, state):
    lab = os.environ.get('HRB_LAB') == '1'
    tenant = os.environ.get('HRB_LOCAL_TENANT', 'lab-a' if lab else '')
    require(re.fullmatch('[a-zA-Z0-9_.:-]{1,150}', tenant) and tenant not in ('1', 'default')
            and (not lab or tenant == 'lab-a'), 'INVALID_TENANT')
    registry = json.loads((root / 'config/source-bound-agents.json').read_text())
    workspace = json.loads((root / 'config/orchestration-workspace.json').read_text())
    validate_workspace(workspace, registry)
    active = [a['id'] for a in registry['agents'] if a.get('enabled') and a.get('private_owner_only')]
    ids = {s['agent_id'] for s in workspace['specialists']} | {'coordinator'}
    require(len(ids) == len(active) == 29 and ids == set(active), 'INVALID_REGISTRY')
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (state / 'run.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        day = datetime.datetime.now(ZoneInfo('Asia/Riyadh')).date().isoformat()
        build = local_build(root)
        history = state / 'receipts'
        history.mkdir(exist_ok=True, mode=0o700)
        target = history / ('daily-' + day + '-' + sha_json([tenant, lab]) + '.json')
        # A replay uses the original proof. PostgreSQL enforces idempotency even
        # if the process was interrupted between dispatch and atomic persistence.
        if target.exists():
            saved = json.loads(target.read_text())
            require(saved['build'] == build and saved['day'] == day and saved['synthetic'] is lab
                    and saved['status'] == 'SUCCEEDED' and saved['count'] == 29 and saved['operations'] == 841
                    and saved['record_sha256'] == sha_json({k:v for k,v in saved.items() if k != 'record_sha256'}),
                    'DAILY_STATE_MISMATCH')
            return dict(saved, replay=True, dispatched_this_run=0)
        report = request_daily(os.environ.get('HRB_LOCAL_TOKEN', ''))
        data = check_daily(report, build, day, tenant, lab, ids)
        data.update(agent_id='coordinator', observed_at=stamp(), specialist_count=28, replay=False,
                    dispatched_this_run=29, automatic_tool_scope=['execute_approved_local_batch'],
                    worker_sha256=hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest())
        data['record_sha256'] = sha_json(data)
        atomic(target, data)
        atomic(state / 'state.json', data)
        return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', default='/opt/hrb-engine-current')
    parser.add_argument('--state', default='/var/lib/hrb-coordinator')
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--audit-all', action='store_true')
    parser.add_argument('--local-batch', action='store_true')
    args = parser.parse_args()
    root, state = pathlib.Path(args.root).resolve(), pathlib.Path(args.state)
    if args.local_batch:
        if args.offline or args.audit_all:
            parser.error('--local-batch conflicts with audit-only flags')
        try:
            outcome = local_batch(root, state)
        except (ValueError, TypeError, KeyError, AttributeError, OSError, http.client.HTTPException,
                subprocess.SubprocessError, RecursionError) as exc:
            reason = str(exc) if type(exc) is ValueError and re.fullmatch('[A-Z_]+', str(exc)) else 'LOCAL_BATCH_FAILED'
            print(json.dumps({'status':'BLOCKED', 'business_execution':False, 'reason':reason}))
            raise SystemExit(1)
        print(json.dumps({k:v for k,v in outcome.items() if k != 'receipts'}))
    else:
        run(root, state, args.offline, audit_all=args.audit_all)
