#!/bin/sh
python3 -I -B -S - <<'HRB_CHECK'
import datetime, http.client, json, subprocess
checks, host = [], "127.0.0.1"
def record(name, ok, evidence):
    checks.append(dict(name=name, state="ok" if ok else "unverified", evidence=evidence))
def probe(name, port, path, valid):
    conn = http.client.HTTPConnection(host, port, timeout=1.5)
    ok, note = False, "No verified response"
    try:
        conn.request("GET", path, headers={"Accept":"application/json"})
        r = conn.getresponse()
        note = "HTTP %d" % r.status
        if r.status == 200:
            note += " without verified JSON"
            body = r.read(131073)
            ok = len(body) <= 131072 and valid(json.loads(body))
    except Exception: pass
    finally: conn.close()
    record(name, ok, "HTTP 200 + verified JSON" if ok else note)
for port in (5678, 15788):
    for path in ("/healthz", "/healthz/readiness"):
        probe("n8n %d %s" % (port, path), port, path, lambda j: j.get("status") == "ok")
probe("HRB engine", 3101, "/api/health", lambda j: j.get("ok") is True and j.get("service") == "hrb-engine")
probe("HRB readiness", 3101, "/ready", lambda j: j.get("ready") is True)
probe("LanguageTool", 18010, "/v2/languages", lambda j: {"ar","en"} <= {x["code"] for x in j})
probe("go2rtc streams API", 11984, "/api/streams", lambda j: isinstance(j, dict))
probe("Media worker", 18120, "/healthz", lambda j: j.get("status") == "ready")
try:
    running = subprocess.check_output(["docker","--host","unix:///var/run/docker.sock","ps","--format","{{.Names}}"], env={"PATH":"/usr/bin:/usr/local/bin:/bin"}, stderr=subprocess.DEVNULL, timeout=3, text=True).splitlines()
except Exception: running = []
for service in ("hrb-tools-languagetool","hrb-tools-go2rtc","hrb-tools-redis","hrb-tools-media-worker","hrb-postgres"):
    record("Docker "+service, service in running, "Running container" if service in running else "Container not confirmed")
print(json.dumps(dict(source="local-hrb-check-v1",time=datetime.datetime.now(datetime.timezone.utc).isoformat(),checks=checks),separators=(",",":")))
HRB_CHECK
