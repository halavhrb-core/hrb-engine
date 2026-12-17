"""Deploy only the two pinned local workflows. Never import cloud schedules."""
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import subprocess
import sys
import time
import tempfile

ROOT=Path(__file__).resolve().parents[2]
UNITS={'hrb-autonomy':'worker','hrb-autonomy-n8n':'runtime'}
N8N='hrb-autonomy-n8n'
UNIT_DIR=Path('/etc/systemd/system')
IDS=['fc18fc52-12a9-4b1c-8030-f1ac73bfc82d','142ca5c2-fb69-4f58-ab2e-71c6aa20c1f1']
AUTH={'hrb-executor-outbound':'HRB_EXECUTOR_TOKEN','hrb-daily-inbound':'HRB_DAILY_N8N_TOKEN',
      'hrb-batch-inbound':'HRB_OWNER_EXECUTION_N8N_TOKEN'}
DIGEST='3d9cff9ab3f6b3362b811878796553a53a45e6e89df2c31999099db435026c56'
FLOW=ROOT/'integrations/n8n/workflows/hrb-private-agents-and-runtime.json'
CLEAN={'PATH':'/usr/local/bin:/usr/bin:/bin','LC_ALL':'C.UTF-8'}
class Gate(Exception):
    pass

def require(ok,reason):
    if not ok:
        raise Gate(reason)

def workflows(raw):
    by_id={w['id']:w for w in json.loads(raw)}
    flows=[by_id[key] for key in IDS]
    schedule=[]
    for flow in flows:
        require(not flow['active'] and flow['settings']['timezone']=='Asia/Riyadh','TIMEZONE')
        for node in flow['nodes']:
            p=node['parameters']
            if node['type'].endswith('.scheduleTrigger'):
                require(flow['id']==IDS[1] and not node.get('disabled'),'WRONG_TRIGGER')
                schedule.extend(p['rule']['interval'])
            if node['type'].endswith('.httpRequest'):
                require(p['url'] in ('http://127.0.0.1:18122/v1/daily','http://127.0.0.1:18122/v1/batch')
                        and p['options']['redirect']['redirect']['followRedirects'] is False,'NONLOCAL')
            if node['type'].endswith(('.httpRequest','.webhook')):
                require(node['credentials']['httpHeaderAuth']['id'] in AUTH,'CREDENTIAL')
    require(schedule==[dict(field='days',daysInterval=1,triggerAtHour=9,triggerAtMinute=0)],'SCHEDULE')
    require(hashlib.sha256(raw).hexdigest()==DIGEST,'WORKFLOW_SHA256')
    return flows

def materialize(folder,env):
    flows=workflows(FLOW.read_bytes())
    require(len({env[x] for x in AUTH.values()})==3 and all(re.fullmatch('[0-9a-f]{64}',env[x]) for x in AUTH.values()),'SEPARATE_TOKENS')
    creds=[dict(id=key,name=key,type='httpHeaderAuth',data=dict(name='Authorization',value='Bearer '+env[token])) for key,token in AUTH.items()]
    for name,body in [('workflows',flows),('credentials',creds)]:
        with (folder/(name+'.json')).open('x') as f:
            json.dump(body,f)

def run(*args,extra=None,sql=None,timeout=180,silent=False):
    # No ambient proxy, libpq service, node hooks, token arguments or customer data in logs.
    r=subprocess.run(args,input=sql,text=True,stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,env={**CLEAN,**(extra or {})},timeout=timeout,check=False)
    if silent:
        return r.returncode==0
    require(r.returncode==0,Path(args[0]).name.upper()+'_FAILED')
    return r.stdout.strip()

def read_config(name,keys):
    f=Path('/etc/hrb')/(name+'.env')
    require(f.is_file() and not f.is_symlink() and f.stat().st_uid==0 and f.stat().st_mode&0o077==0,'PRIVATE_ENV')
    require(all(not d.is_symlink() and d.stat().st_uid==0 and not d.stat().st_mode&0o022 for d in f.parents),'UNTRUSTED_CONFIG')
    cfg={}
    for line in f.read_text().splitlines():
        if not line or line.startswith('#'):
            continue
        k,s,v=line.partition('=')
        require(s and k in keys and k not in cfg and re.fullmatch('[a-zA-Z0-9_.:/@-]+',v),'CONFIG')
        cfg[k]=v
    require(set(cfg)==set(keys),'INCOMPLETE_ENV')
    return cfg

def runtime_credentials():
    return read_config('n8n',list(AUTH.values())+['DB_POSTGRESDB_'+k for k in ['USER','PASSWORD','HOST','PORT','DATABASE']]+['N8N_ENCRYPTION_KEY'])

def config():
    n=runtime_credentials()
    w=read_config('autonomy',['HRB_LOCAL_TENANT','HRB_LOCAL_TOKEN','DATABASE_URL'])
    owner=read_config('autonomy-owner',['PGPASSWORD'])
    t=w['HRB_LOCAL_TENANT']
    require(re.fullmatch('[a-zA-Z0-9_.:-]{1,150}',t) and t not in ['1','default','lab-a','lab-b'],'TENANT')
    require(w['HRB_LOCAL_TOKEN']==n['HRB_EXECUTOR_TOKEN'],'EXECUTOR_TOKEN')
    require(len(set(n[x] for x in list(AUTH.values())+['N8N_ENCRYPTION_KEY']))==4,'KEY_REUSE')
    require(all(re.fullmatch('[0-9a-f]{64}',n[x]) for x in list(AUTH.values())+['N8N_ENCRYPTION_KEY']),'TOKEN')
    require(re.fullmatch(r'postgresql://hrb_autonomy:[A-Za-z0-9_.-]{20,}@127\.0\.0\.1:5432/hrb_autonomy',w['DATABASE_URL']),'WORKER_DB')
    require([n['DB_POSTGRESDB_'+k] for k in ['USER','HOST','PORT','DATABASE']]==['hrb_n8n','127.0.0.1','5432','hrb_n8n'],'N8N_DB')
    require(all(re.fullmatch('[a-zA-Z0-9_.-]{20,}',s) for s in (n['DB_POSTGRESDB_PASSWORD'],owner['PGPASSWORD'])),'DB_PASSWORD')
    pg=dict(PGHOST='127.0.0.1',PGPORT='5432',PGCONNECT_TIMEOUT='5')
    return t,dict(pg,PGDATABASE='hrb_autonomy',PGUSER='hrb_autonomy_owner',**owner),dict(pg,
        PGDATABASE='hrb_n8n',PGUSER='hrb_n8n',PGPASSWORD=n['DB_POSTGRESDB_PASSWORD'])

def query(pg,sql,*args):
    return run('psql','-X','-Atq','-v','ON_ERROR_STOP=1',*args,sql=sql,extra=pg)

def verify_role(pg):
    require(query(pg,"SELECT current_user||':'||current_database() FROM pg_roles WHERE rolname=current_user AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)")==
            pg['PGUSER']+':'+pg['PGDATABASE'],'ROLE')

def install_sql(owner,tenant):
    # Refuse reassignment of a dedicated worker. Reinstall policies atomically for repeat deploys.
    prefix="""
SELECT pg_advisory_xact_lock(hashtextextended('hrb705-worker-scope',0));
CREATE TABLE IF NOT EXISTS hrb_local.worker_binding(worker text PRIMARY KEY, tenant text NOT NULL);
REVOKE ALL ON hrb_local.worker_binding FROM PUBLIC, :"worker";
INSERT INTO hrb_local.worker_binding VALUES (:'worker',:'tenant') ON CONFLICT DO NOTHING;
SELECT set_config('hrb.bind_worker',:'worker',true), set_config('hrb.bind_tenant',:'tenant',true);
DO $$ DECLARE w text := current_setting('hrb.bind_worker'); r text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM hrb_local.worker_binding WHERE worker=w AND tenant=current_setting('hrb.bind_tenant'))
    OR EXISTS(SELECT FROM pg_auth_members WHERE member=w::regrole)
 THEN RAISE EXCEPTION 'Worker role mismatch'; END IF;
 FOREACH r IN ARRAY ARRAY['requests','approved','daily'] LOOP
   EXECUTE format('DROP POLICY IF EXISTS %I ON hrb_local.%I','scope_'||substr(md5(w),1,24),r);
 END LOOP;
END $$;
"""
    guard=(ROOT/'integrations/n8n/scripts/operation-guard.sql').read_text()
    install=(ROOT/'autonomy/install.sql').read_text()
    grants=(ROOT/'autonomy/grants.sql').read_text()
    # SQL files already have outer transactions. Fold them into the same transaction as the binding lock.
    def inner(s):
        require(s.count('\nBEGIN;')==1 and s.rstrip().endswith('COMMIT;'),'SQL_LAYOUT')
        return s.split('\nBEGIN;',1)[1].rsplit('COMMIT;',1)[0]
    query(owner,'BEGIN;\n'+guard+'\n'+inner(install)+prefix+inner(grants)+'\nCOMMIT;', '-v','worker=hrb_autonomy','-v','tenant='+tenant)

def inspect_db(pg):
    if query(pg,"SELECT to_regclass('public.workflow_entity') IS NULL")=='t':
        return [],False,False
    creds=query(pg,"SELECT id FROM public.credentials_entity ORDER BY id").splitlines()
    require(not creds or set(creds)==set(AUTH),'OTHER_CREDENTIALS')
    data=query(pg,'''SELECT row_to_json(x) FROM (
        SELECT w.id, w.active, w."activeVersionId" AS published, w."versionId" AS current,
          w.settings,w.nodes,w.connections,h.nodes AS saved,h.connections AS edges
        FROM public.workflow_entity w LEFT JOIN public.workflow_history h
        ON h."workflowId"=w.id AND h."versionId"=w."versionId") x''')
    rows=[json.loads(line) for line in data.splitlines()]
    if not rows:
        return [],False,bool(creds)
    require(creds and {r['id'] for r in rows}==set(IDS),'DEDICATED_N8N_REQUIRED')
    expected={w['id']:w for w in workflows(FLOW.read_bytes())}
    for r in rows:
        w=expected[r['id']]
        require(r['nodes']==r['saved']==w['nodes'] and r['connections']==r['edges']==w['connections']
                and all(r['settings'].get(k)==v for k,v in w['settings'].items()),'N8N_CONTENT_DRIFT')
        require((r['published']==r['current'] if r['active'] else r['published'] is None),'PUBLICATION_DRIFT')
    return sorted(r['id'] for r in rows if r['active']),True,True

def cli(*args):
    live=args==('live',)
    gate=args==('gate',) or live
    user='hrb-autonomy' if gate else N8N
    config_path='autonomy.env' if gate else 'n8n.env'
    properties=['WorkingDirectory='+str(ROOT),'ProtectHome=true','ProtectSystem=strict','PrivateTmp=true',
                'NoNewPrivileges=true','IPAddressDeny=any','IPAddressAllow=localhost','RuntimeMaxSec=240',
                'Nice=19','IOSchedulingClass=idle','UMask=0077','EnvironmentFile=/etc/hrb/'+config_path]
    if gate:
        cmd=['/usr/bin/node',str(ROOT/'scripts/hrb705'/('live.mjs' if live else 'n8n-gate.mjs'))]
    else:
        properties+=['StateDirectory='+N8N,'StateDirectoryMode=0700','RuntimeDirectory='+N8N+'-import','RuntimeDirectoryMode=0700']
        cmd=['/bin/bash',str(ROOT/'scripts/hrb705/n8n-service.sh'),*args]
    return run('systemd-run','--wait','--collect','--quiet','--pipe','--uid='+user,'--slice=hrb-autonomy-bg.slice',
               *('--property='+p for p in properties),'--',*cmd,timeout=260,
               sql=runtime_credentials()['HRB_DAILY_N8N_TOKEN'] if live else None)

def active(unit):
    return run('systemctl','is-active','--quiet',unit,silent=True)

def enabled(unit):
    return run('systemctl','is-enabled','--quiet',unit,silent=True)

def user(name):
    try:
        u=pwd.getpwnam(name)
    except KeyError:
        run('/usr/sbin/useradd','--system','--user-group','--no-create-home','--shell','/usr/sbin/nologin',name)
        u=pwd.getpwnam(name)
    require(u.pw_uid!=0 and u.pw_shell in ('/sbin/nologin','/usr/sbin/nologin','/bin/false') and
            os.getgrouplist(name,u.pw_gid)==[u.pw_gid] and u.pw_gid!=0,'DEDICATED_USER')

def save(path,body):
    with tempfile.NamedTemporaryFile(dir=path.parent,mode='w',delete=False) as f:
        f.write(body)
        f.flush()
        os.fsync(f.fileno())
    Path(f.name).replace(path)

def systemd_file(name):
    return UNIT_DIR/(name+'.service')

def unit_text(name):
    unit=(ROOT/('ops/hrb705/n8n-'+UNITS[name]+'.service')).read_text()
    require('Slice=hrb-autonomy-bg.slice' in unit and 'IPAddressDeny=any' in unit and
            'IPAddressAllow=localhost' in unit and '@RELEASE@' in unit,'RESOURCE_ISOLATION')
    return unit.replace('@RELEASE@',str(ROOT))

def verify_start():
    for _ in range(120):
        if active(N8N) and active('hrb-autonomy') and run('curl','--disable','--noproxy','*','-fsS','--max-time','2',
                'http://127.0.0.1:15788/healthz/readiness',silent=True):
            status=run('curl','--disable','--noproxy','*','-fsS','--max-time','2','http://127.0.0.1:15788/healthz/readiness')
            require(json.loads(status).get('status')=='ok','N8N_READINESS')
            codes=[run('curl','--disable','--noproxy','*','--max-time','3','-sS','-o','/dev/null','-w','%{http_code}',
                '-X','POST','http://127.0.0.1:15788/webhook/'+p) for p in ['hrb-autonomy','hrb-autonomy-daily']]
            if all(code in ('401','403') for code in codes):
                return
            require(all(code in ('401','403','404') for code in codes),'WEBHOOK_AUTH')
        time.sleep(1)
    raise Gate('N8N_NOT_READY')

def fingerprint(n):
    rows=query(n,"SELECT id || ':' || encode(sha256(convert_to(data,'UTF8')),'hex') FROM public.credentials_entity ORDER BY id")
    return hashlib.sha256((rows+hashlib.sha256(Path('/etc/hrb/n8n.env').read_bytes()).hexdigest()).encode()).hexdigest()

def publish(n,wanted):
    was,installed,_=inspect_db(n)
    require(installed,'MISSING_WORKFLOWS')
    for key in was:
        if key not in wanted:
            cli('unpublish:workflow','--id='+key)
    for key in wanted:
        if key not in was:
            cli('publish:workflow','--id='+key)
    require(inspect_db(n)[0]==sorted(wanted),'N8N_PUBLICATION')

def deploy(mode):
    require(os.geteuid()==0 and str(ROOT)==os.environ.get('HRB_ROOT') and
            re.fullmatch('/opt/hrb/releases/[0-9a-f]{40}',str(ROOT)),'RELEASE_ROOT')
    state=Path(os.environ['HRB_STATE_DIR'])
    require(state.is_absolute() and state.resolve()==state and state.is_dir() and state.stat().st_uid==0
            and state.stat().st_mode&0o077==0,'PRIVATE_JOURNAL')
    marker=state/'n8n-transaction.json'
    if mode=='--rollback' and not marker.exists():
        return
    tenant,owner,n=config()
    stamp=Path('/etc/hrb/n8n-credentials.sha256')
    if mode=='--prepare':
        require(not marker.exists(),'REUSED_JOURNAL')
        require(not enabled('hrb-coordinator.timer') and not active('hrb-coordinator.timer') and
                not active('hrb-coordinator.service'),'DUPLICATE_COORDINATOR')
        for account in UNITS:
            user(account)
        verify_role(owner)
        verify_role(n)
        was,installed,creds=inspect_db(n)
        require(not creds or stamp.is_file() and stamp.read_text()==fingerprint(n),'UNMANAGED_CREDENTIALS')
        install_sql(owner,tenant)
        if not installed:
            require(not active(N8N),'N8N_BUSY')
            cli('import','existing' if creds else 'new')
            require(inspect_db(n)==([],True,True),'N8N_IMPORT')
            save(stamp,fingerprint(n))
        old={}
        for name in UNITS:
            f=systemd_file(name)
            require(not f.is_symlink() and (not f.exists() or f.is_file()),'UNMANAGED_UNIT')
            old[name]={'enabled':enabled(name),'active':active(name),'body':f.read_text() if f.exists() else None}
        save(marker,json.dumps(dict(root=str(ROOT),was=was,old=old,changed=False)))
        print(json.dumps(dict(workflows=2,guard=1,imported=int(not installed),schedules_added=0)))
        return
    journal=json.loads(marker.read_text())
    require(journal['root']==str(ROOT),'JOURNAL_SHA')
    if mode=='--gate':
        verified=json.loads(cli('gate'))
        require(verified['agents']==29 and verified['operations']==841,'LIVE_APPROVALS')
        print(json.dumps(verified))
        return
    if mode=='--activate':
        require(not journal['changed'] and inspect_db(n)[0]==journal['was'] and
                stamp.read_text()==fingerprint(n),'PREPARATION_DRIFT')
        require(not enabled('hrb-coordinator.timer') and not active('hrb-coordinator.timer') and
                not active('hrb-coordinator.service'),'DUPLICATE_COORDINATOR')
        # No mutation or queue resumption before the operator-controlled live inputs pass.
        verified=json.loads(cli('gate'))
        require(verified['agents']==29 and verified['operations']==841,'LIVE_APPROVALS')
        journal['changed']=True
        save(marker,json.dumps(journal))
        for name in reversed(UNITS):
            if active(name):
                run('systemctl','stop',name+'.service')
        for name in UNITS:
            save(systemd_file(name),unit_text(name))
        run('systemctl','daemon-reload')
        publish(n,IDS)
        for name in UNITS:
            run('systemctl','enable','--now',name+'.service')
        verify_start()
        require(inspect_db(n)[0]==sorted(IDS),'DEACTIVATED')
        print(json.dumps(dict(verified,schedules=1,hour=9,minute=0,max_days=100,published=2)))
    elif journal['changed']:
        for name in reversed(UNITS):
            if active(name):
                run('systemctl','stop',name+'.service')
            if enabled(name):
                run('systemctl','disable',name+'.service')
        publish(n,journal['was'])
        for name,entry in journal['old'].items():
            f=systemd_file(name)
            if entry['body'] is None:
                f.unlink(missing_ok=True)
            else:
                save(f,entry['body'])
        run('systemctl','daemon-reload')
        for name,entry in journal['old'].items():
            if entry['enabled']:
                run('systemctl','enable',name+'.service')
            if entry['active']:
                run('systemctl','start',name+'.service')
        journal['changed']=False
        save(marker,json.dumps(journal))

def main(argv):
    if len(argv)==2 and argv[0]=='--materialize':
        return materialize(Path(argv[1]),os.environ)
    require(len(argv)==1 and argv[0] in ('--dry-run','--prepare','--gate','--activate','--rollback'),'ARGUMENT')
    workflows(FLOW.read_bytes())
    for name in UNITS:
        unit_text(name)
    if argv[0]=='--dry-run':
        app=(ROOT/'autonomy/run.mjs').read_text()
        require(all(s in app for s in ('quota.used<100','DAILY_CAP_REACHED','hrb_n8n_guard.admit',
                            'MISSING_APPROVED_INPUT','operations.length===29')),'QUEUE_CONTRACT')
        print(json.dumps(dict(workflows=2,schedules=1,hour=9,minute=0,timezone='Asia/Riyadh',
            agents=29,operations=841,max_days=100,remote_nodes=0,mutations=0,workflow_sha256=DIGEST)))
        return
    deploy(argv[0])

if __name__=='__main__':
    os.umask(0o077)
    try:
        main(sys.argv[1:])
    except Exception as e:
        print('N8N_BLOCKED',e if isinstance(e,Gate) else type(e).__name__,file=sys.stderr)
        sys.exit(65)
