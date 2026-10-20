#!/usr/bin/env python3
"""Local owner coordinator: bounded model planning + durable read-only dispatch."""
import argparse
import datetime
import fcntl
import hashlib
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
        atomic(history/(datetime.datetime.utcnow().strftime('%Y%m%dT%H%M%S%f')+'.json'),{'observed_at':stamp(),'model_status':model_status,'receipts':receipts})
        print(json.dumps({'specialist_count':len(agents),'model_status':model_status,'planned_profiles':len(proposals),'dispatched_this_run':len(receipts)}))
        return data

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--root',default='/opt/hrb-engine-current');parser.add_argument('--state',default='/var/lib/hrb-coordinator');parser.add_argument('--offline',action='store_true');parser.add_argument('--audit-all',action='store_true');args=parser.parse_args()
    run(pathlib.Path(args.root),pathlib.Path(args.state),args.offline,audit_all=args.audit_all)

