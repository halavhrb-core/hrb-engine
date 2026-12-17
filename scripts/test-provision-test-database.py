"""Offline regression test. Usage: python3 check_provision.py scripts/provision-test-database.sh"""
import sys, subprocess, tempfile, shutil, hashlib
from pathlib import Path
source=Path(sys.argv[1]).resolve()
print('sha256',hashlib.sha256(source.read_bytes()).hexdigest())
notice='NOTICE: relation "assets" already exists, skipping'
error='ERROR: relation "asset_movements" does not exist'
cases=[
 ('fresh',0,'',0),
 ('harmless replay',0,notice,0),
 ('real error',3,error,1),
 ('notice then error',3,notice+'\n'+error,1),
 ('unique violation',3,'ERROR: duplicate key value violates unique constraint "assets_tenant_number_uq"',1),
 ('duplicate table',3,'ERROR: relation "assets" already exists',1),
 ('notice then disconnect',2,notice+'\nconnection to server was lost',1),
 ('client failure',1,'',1)]
with tempfile.TemporaryDirectory(prefix='hrb76-') as tmp:
    base=Path(tmp)
    tools=base/'bin'
    tools.mkdir()
    for name in ('bash','node','grep','sed','head','ls','sort','basename'):
        (tools/name).symlink_to(Path(shutil.which(name)).resolve())
    for name,body in [('pg_isready','exit 0'),('psql',r"""
case " $* " in
  *" -f "*) printf '%s\n' "$*" >> calls
            printf '%s\n' "$REPLY_TEXT" >&2
            exit "$REPLY_CODE" ;;
  *'SELECT count('* ) echo 144 ;;
  *'SELECT 1'*) echo 1 ;;
  *) exit 70 ;;
esac
""")]:
        script=tools/name
        script.write_text('#!/bin/bash\n'+body+'\n')
        script.chmod(0o700)
    (base/'drizzle/meta').mkdir(parents=True)
    tag='0072_operational_assets'
    (base/'drizzle'/(tag+'.sql')).write_text('SELECT 1;\n')
    passed=0
    for mode in ('journal','post-journal'):
        (base/'drizzle/meta/_journal.json').write_text('{"entries":'+('[{"tag":"'+tag+'"}]' if mode=='journal' else '[]')+'}')
        for label,code,msg,want in cases:
            (base/'calls').write_text('')
            run=subprocess.run(['/bin/bash',str(source)],cwd=base,env={'PATH':str(tools),'REPLY_CODE':str(code),
              'REPLY_TEXT':msg,'HOME':tmp,'LC_ALL':'C','HRB_TEST_DB_PASSWORD':'synthetic-only'},
              capture_output=True,text=True,timeout=10)
            calls=(base/'calls').read_text().splitlines()
            ok=(len(calls)==1 and tag in calls[0] and run.returncode==want
                and ('DATABASE_URL=' in run.stdout)==(want==0)
                and (want==0 or '1 migration(s) failed' in run.stdout))
            print(mode,label,'psql='+str(code),'expected='+str(want),'actual='+str(run.returncode),'PASS' if ok else 'FAIL')
            passed+=int(ok)
    print('passed',passed,'of',2*len(cases))
    sys.exit(0 if passed==2*len(cases) else 1)
