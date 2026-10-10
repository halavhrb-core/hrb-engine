#!/usr/bin/env python3
"""Read-only service checks plus synthetic media transformation. No customer payload."""
import json, subprocess, urllib.request, urllib.parse, sys, datetime
from pathlib import Path
r={"checkedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),"scope":"SYNTHETIC_AND_HEALTH_ONLY","customerDataReads":0,"customerDataWrites":0,"checks":{}}
def cmd(args):
 return subprocess.check_output(args,stderr=subprocess.STDOUT,timeout=90).decode().strip()
def check(name,fn):
 try:r["checks"][name]={"status":"PASS","result":fn()}
 except Exception as e:r["checks"][name]={"status":"FAIL","error":str(e)}
def http(url):
 with urllib.request.urlopen(url,timeout=30) as f:return {"httpStatus":f.status}
def lt(language,text):
 d=json.load(urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:18010/v2/check",data=urllib.parse.urlencode({"language":language,"text":text}).encode()),timeout=45))
 assert d["language"]["code"]==language
 if language=="en-US":assert len(d["matches"])>0
 return {"language":d["language"]["code"],"matches":len(d["matches"])}
check("media",lambda:json.loads(cmd(["docker","run","--rm","--network","none","--memory=512m","--cpus=1","--read-only","--tmpfs","/tmp:size=128m","--cap-drop=ALL","--security-opt=no-new-privileges:true","hrb/media-tools:20261007"])))
check("languagetoolEnglish",lambda:lt("en-US","This are a test."))
check("languagetoolArabic",lambda:lt("ar","هذه تجربة للتدقيق اللغوي."))
check("go2rtc",lambda:{"streams":json.load(urllib.request.urlopen("http://127.0.0.1:11984/api/streams",timeout=15))})
check("redis",lambda:cmd(["docker","exec","hrb-tools-redis","redis-cli","-p","16379","PING"]))
check("redisVersion",lambda:cmd(["docker","exec","hrb-tools-redis","redis-server","--version"]))
check("n8n",lambda:http("http://127.0.0.1:5678/healthz"))
check("HRBLogin",lambda:http("https://hrb.it.com/login"))
check("HRBRoot",lambda:http("https://hrb.it.com"))
check("HRBServices",lambda:cmd(["systemctl","is-active","hrb-platform","hrb-frontend"]))
check("productionRelease",lambda:cmd(["readlink","-f","/opt/hrb-engine-current"]))
check("postgresReuse",lambda:cmd(["docker","exec","hrb-postgres","sh","-c",'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select to_regclass(\'public.operations_outbox\'),to_regclass(\'public.operations_idempotency\'),to_regclass(\'public.operations_audit_events\');"']))
def states():
 values=[json.loads(x) for x in cmd(["docker","inspect","hrb-tools-languagetool","hrb-tools-go2rtc","hrb-tools-redis","--format","{{json .State}}"]).splitlines()]
 assert all(v["Running"] and not v["Restarting"] and not v["OOMKilled"] for v in values)
 return values
check("runtimeContainers",states)
# The container state uses only health/runtime fields, never environment secrets.
r["status"]="PASS" if all(v["status"]=="PASS" for v in r["checks"].values()) else "FAIL"
out=Path(sys.argv[1]);out.write_text(json.dumps(r,indent=2)+"\n");print(json.dumps(r));sys.exit(0 if r["status"]=="PASS" else 1)
