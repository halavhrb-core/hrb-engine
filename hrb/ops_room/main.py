"""HRB Ops Room — uses gRPC + NATS + Arrow + OpenBao.
SSE streaming dashboard + approval engine + audit replay."""
import os, asyncio, json, uuid, time, hashlib, re, base64
from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
from typing import Optional, AsyncGenerator

import grpc
import httpx
import nats
import orjson
import pyarrow.flight as flight
import jwt as pyjwt
import uvicorn
from fastapi import FastAPI, Request, HTTPException, Form, Cookie, Depends
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse, RedirectResponse, PlainTextResponse

import kernel_pb2 as pb
import kernel_pb2_grpc as pbg

# ─── config ─────────────────────────────────────────────────────
KERNEL_GRPC  = os.environ.get("KERNEL_GRPC", "grpc_bridge:50051")
KERNEL_HTTP  = os.environ.get("KERNEL_HTTP", "http://kernel:8080")
NATS_URL     = os.environ.get("NATS_URL", "nats://nats:4222")
NATS_USER    = os.environ.get("NATS_USER", "hrb")
NATS_PASS    = open(os.environ["NATS_PASSWORD_FILE"]).read().strip()
ARROW_BRIDGE = os.environ.get("ARROW_BRIDGE", "arrow_bridge:8815")
ARROW_TOKEN  = open(os.environ["ARROW_TOKEN_FILE"]).read().strip()
BAO_ADDR     = os.environ.get("OPENBAO_ADDR", "http://openbao:8200")
BAO_TOKEN    = open(os.environ["OPENBAO_TOKEN_FILE"]).read().strip()
ADMIN_PW     = open(os.environ["ADMIN_PASSWORD_FILE"]).read().strip()
JWT_KEY      = open(os.environ["JWT_SIGNING_KEY_FILE"]).read().strip()
TLS_CA       = os.environ.get("TLS_CA", "/tls/grpc_ca.crt")
TLS_CERT     = os.environ.get("TLS_CERT", "/tls/ops_room.crt")
TLS_KEY      = os.environ.get("TLS_KEY", "/tls/ops_room.key")
PORT         = int(os.environ.get("OPS_PORT", "9090"))

DANGEROUS = [
    r"\brm\s+-rf\b", r"\bdrop\s+(database|table)\b", r"\bdelete\s+from\b(?!.*where)",
    r":\(\)\s*\{.*\}\s*;", r"\bchmod\s+777\b", r"\b(curl|wget)\b.*\|\s*(bash|sh)\b",
]

# ─── lifespan ───────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    with open(TLS_CA,"rb") as f: ca=f.read()
    with open(TLS_CERT,"rb") as f: crt=f.read()
    with open(TLS_KEY,"rb") as f: key=f.read()
    creds = grpc.ssl_channel_credentials(ca, key, crt)
    app.state.grpc_channel = grpc.aio.secure_channel(
        KERNEL_GRPC, creds,
        options=[("grpc.ssl_target_name_override", "grpc_bridge")])
    app.state.grpc = pbg.KernelStub(app.state.grpc_channel)

    app.state.nats = await nats.connect(NATS_URL, user=NATS_USER, password=NATS_PASS,
                                        reconnect_time_wait=2, max_reconnect_attempts=-1)
    app.state.http = httpx.AsyncClient(base_url=KERNEL_HTTP, timeout=15.0)
    app.state.bao  = httpx.AsyncClient(base_url=BAO_ADDR,
                                       headers={"X-Vault-Token": BAO_TOKEN}, timeout=5.0)
    # arrow flight client
    app.state.arrow = flight.FlightClient(f"grpc://{ARROW_BRIDGE}")
    try:
        app.state.arrow.authenticate(_ArrowAuth(ARROW_TOKEN))
    except Exception as e:
        print(f"[ops_room] arrow auth deferred: {e}", flush=True)

    app.state.event_queue: asyncio.Queue = asyncio.Queue(maxsize=1000)
    app.state.approvals: dict = {}

    async def event_fanout(msg):
        try:
            await app.state.event_queue.put(
                {"subject": msg.subject, "data": orjson.loads(msg.data)})
        except Exception:
            pass
    await app.state.nats.subscribe("hrb_events.>", cb=event_fanout)
    await app.state.nats.subscribe("hrb_audit.entry", cb=event_fanout)

    yield
    await app.state.bao.aclose()
    await app.state.http.aclose()
    await app.state.nats.drain()
    await app.state.grpc_channel.close()

class _ArrowAuth(flight.ClientAuthHandler):
    def __init__(self, token): self._t = token; self._b = b""
    def authenticate(self, outgoing, incoming):
        outgoing.write(self._t.encode()); self._b = incoming.read()
    def get_token(self): return self._b

app = FastAPI(lifespan=lifespan)

# ─── auth (ops-room admin) ──────────────────────────────────────
SESSION_COOKIE = "hrb_ops_session"

def issue_session(principal: str) -> str:
    now = datetime.now(timezone.utc)
    return pyjwt.encode({"sub": principal, "iss": "hrb-ops",
                         "iat": int(now.timestamp()),
                         "exp": int((now + timedelta(hours=8)).timestamp())},
                        JWT_KEY, algorithm="HS256")

def require_session(session: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)):
    if not session:
        raise HTTPException(401, "login required")
    try:
        return pyjwt.decode(session, JWT_KEY, algorithms=["HS256"], issuer="hrb-ops")
    except pyjwt.PyJWTError as e:
        raise HTTPException(401, f"bad session: {e}")

@app.get("/login", response_class=HTMLResponse)
async def login_page():
    return LOGIN_HTML

@app.post("/login")
async def login(password: str = Form(...)):
    if password != ADMIN_PW:
        return HTMLResponse(LOGIN_HTML.replace("__ERR__", "كلمة المرور غير صحيحة"), status_code=401)
    tok = issue_session("admin")
    r = RedirectResponse("/", status_code=303)
    r.set_cookie(SESSION_COOKIE, tok, httponly=True, secure=False, samesite="strict", max_age=8*3600)
    return r

@app.post("/logout")
async def logout():
    r = RedirectResponse("/login", status_code=303)
    r.delete_cookie(SESSION_COOKIE)
    return r

# ─── dashboard ──────────────────────────────────────────────────
@app.get("/", response_class=HTMLResponse)
async def root(_=Depends(require_session)):
    return DASH_HTML

@app.get("/healthz", response_class=PlainTextResponse)
async def healthz(): return "ok"

# ─── kernel proxy via gRPC bridge ───────────────────────────────
@app.post("/api/room/write")
async def room_write(req: Request, _=Depends(require_session)):
    body = await req.json()
    kernel_tok = body.get("kernel_token", "")
    resp = await req.app.state.grpc.RoomWrite(
        pb.RoomWriteReq(token=kernel_tok, room=body["room"],
                        payload_json=orjson.dumps(body.get("payload", {}))))
    return {"id": resp.id}

@app.get("/api/room/{room}")
async def room_read(room: str, req: Request, kernel_token: str, limit: int = 50,
                    _=Depends(require_session)):
    resp = await req.app.state.grpc.RoomRead(
        pb.RoomReadReq(token=kernel_token, room=room, limit=limit))
    return [json.loads(x) for x in resp.items_json]

@app.get("/api/distribution/{key}")
async def shard_lookup(key: str, req: Request, kernel_token: str,
                       _=Depends(require_session)):
    r = await req.app.state.http.get(
        f"/api/distribution/shard/{key}",
        headers={"Authorization": f"Bearer {kernel_token}"})
    return r.json()

# ─── arrow bulk read ────────────────────────────────────────────
@app.get("/api/arrow/room/{room}")
async def arrow_read(room: str, tenant_id: str, req: Request, limit: int = 1000,
                     _=Depends(require_session)):
    def fetch():
        ticket = flight.Ticket(orjson.dumps(
            {"tenant_id": tenant_id, "room": room, "limit": limit}))
        reader = req.app.state.arrow.do_get(ticket)
        return reader.read_all().to_pylist()
    rows = await asyncio.get_event_loop().run_in_executor(None, fetch)
    return rows

# ─── approval engine ────────────────────────────────────────────
def classify(action: str, payload: dict) -> str:
    if action in ("read", "ai_chat", "shard.lookup"): return "safe"
    if action == "room.write": return "low"
    if action == "shell":
        cmd = payload.get("command", "")
        if any(re.search(p, cmd, re.IGNORECASE) for p in DANGEROUS):
            return "critical"
        return "high"
    return "critical"

@app.post("/api/approve/request")
async def approve_request(req: Request, _=Depends(require_session)):
    body = await req.json()
    action  = body.get("action", "")
    payload = body.get("payload", {})
    reason  = body.get("reason", "")
    if not reason or len(reason) < 4:
        raise HTTPException(400, "السبب مطلوب (4 حروف على الأقل)")
    risk = classify(action, payload)
    rid  = uuid.uuid4().hex
    sig  = hashlib.sha256(f"{rid}|{action}|{reason}".encode()).hexdigest()
    req.app.state.approvals[rid] = {
        "id": rid, "action": action, "payload": payload, "reason": reason,
        "risk": risk, "sig": sig,
        "expires": time.time() + 120, "status": "pending"
    }
    await req.app.state.nats.publish(
        "hrb_events.approval.requested",
        orjson.dumps({"id": rid, "action": action, "risk": risk, "reason": reason}))
    return {"id": rid, "risk": risk, "expires_in": 120}

@app.post("/api/approve/{rid}/confirm")
async def approve_confirm(rid: str, req: Request, _=Depends(require_session)):
    body = await req.json()
    a = req.app.state.approvals.get(rid)
    if not a:
        raise HTTPException(404, "غير موجود")
    if a["status"] != "pending":
        raise HTTPException(400, f"حالة: {a['status']}")
    if time.time() > a["expires"]:
        a["status"] = "expired"
        raise HTTPException(400, "انتهت الصلاحية")
    if a["risk"] in ("high", "critical"):
        if body.get("password") != ADMIN_PW:
            raise HTTPException(401, "تأكيد كلمة المرور مطلوب")
    a["status"] = "approved"

    # forward to kernel audit through HTTP (kernel signs into ledger)
    try:
        await req.app.state.nats.publish(
            "hrb_audit.entry",
            orjson.dumps({"action": a["action"], "risk": a["risk"], "reason": a["reason"]}))
    except Exception:
        pass
    return {"id": rid, "status": "approved"}

@app.get("/api/approvals")
async def list_approvals(_=Depends(require_session)):
    return list(app.state.approvals.values())[-50:]

# ─── SSE live event stream ──────────────────────────────────────
@app.get("/api/stream")
async def stream(req: Request, _=Depends(require_session)):
    async def gen() -> AsyncGenerator[bytes, None]:
        q: asyncio.Queue = req.app.state.event_queue
        yield b": connected\n\n"
        while True:
            try:
                ev = await asyncio.wait_for(q.get(), timeout=15)
                yield f"event: {ev['subject']}\ndata: {orjson.dumps(ev['data']).decode()}\n\n".encode()
            except asyncio.TimeoutError:
                yield b": ping\n\n"
            if await req.is_disconnected():
                break
    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

# ─── OpenBao read passthrough (admin-only) ──────────────────────
@app.get("/api/vault/{path:path}")
async def vault_get(path: str, req: Request, _=Depends(require_session)):
    r = await req.app.state.bao.get(f"/v1/hrb/data/{path}")
    if r.status_code == 404:
        raise HTTPException(404, "not found")
    r.raise_for_status()
    return r.json().get("data", {}).get("data", {})

# ─── HTML ───────────────────────────────────────────────────────
LOGIN_HTML = """<!doctype html><html lang=ar dir=rtl><meta charset=utf-8>
<title>HRB Ops</title><style>
body{font-family:sans-serif;background:#0b1020;color:#e2e8f0;display:grid;place-items:center;height:100vh;margin:0}
form{background:#111827;padding:32px;border-radius:12px;min-width:320px;box-shadow:0 10px 40px rgba(0,0,0,.5)}
input{width:100%;padding:12px;background:#0b1020;border:1px solid #334155;color:#e2e8f0;border-radius:6px;margin:8px 0}
button{width:100%;padding:12px;background:#10b981;color:#fff;border:0;border-radius:6px;cursor:pointer;font-weight:600}
.err{color:#f87171;font-size:14px;margin-top:8px;min-height:1em}
h1{margin:0 0 16px;font-size:20px}
</style><form method=post action=/login><h1>غرفة العمليات — HRB</h1>
<input type=password name=password placeholder="كلمة مرور المؤسس" autofocus required>
<button type=submit>دخول</button><div class=err>__ERR__</div></form>"""

DASH_HTML = """<!doctype html><html lang=ar dir=rtl><meta charset=utf-8>
<title>HRB Ops Room</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#0b1020;color:#e2e8f0}
header{background:#111827;padding:12px 20px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #334155}
h1{margin:0;font-size:18px}.grid{display:grid;grid-template-columns:240px 1fr 360px;gap:12px;padding:12px;height:calc(100vh - 56px)}
.card{background:#111827;border-radius:8px;padding:14px;overflow:auto;border:1px solid #1f2937}
.card h3{margin:0 0 8px;font-size:13px;color:#94a3b8;text-transform:uppercase;letter-spacing:.06em}
.btn{display:block;width:100%;text-align:right;background:#1f2937;color:#e2e8f0;border:0;padding:8px 12px;border-radius:6px;margin-bottom:6px;cursor:pointer}
.btn:hover{background:#374151}.btn.danger{background:#7f1d1d}.btn.primary{background:#059669}
input,textarea,select{width:100%;background:#0b1020;border:1px solid #334155;color:#e2e8f0;padding:8px;border-radius:6px;margin-bottom:6px;font:inherit}
.event{padding:6px 8px;font-size:12px;border-right:3px solid #334155;margin-bottom:4px;background:#0b1020;border-radius:4px}
.event.audit{border-right-color:#f59e0b}.event.approval{border-right-color:#ef4444}
.tag{display:inline-block;padding:2px 6px;border-radius:4px;font-size:11px;background:#334155}
.tag.safe{background:#065f46}.tag.low{background:#1e40af}.tag.high{background:#92400e}.tag.critical{background:#7f1d1d}
.row{display:flex;gap:6px}.row > *{flex:1}
.muted{color:#64748b;font-size:11px}
</style>
<header>
  <h1>⚡ غرفة العمليات — HRB</h1>
  <div><span id=conn class=tag>متصل…</span>
    <form method=post action=/logout style=display:inline><button class="btn danger" style=padding:4px 10px>خروج</button></form>
  </div>
</header>
<div class=grid>
  <section class=card>
    <h3>الغرف</h3>
    <button class=btn onclick="switchRoom('قيادة')">١. القيادة</button>
    <button class=btn onclick="switchRoom('مستندات')">٢. المستندات</button>
    <button class=btn onclick="switchRoom('محاسبة')">٣. المحاسبة</button>
    <button class=btn onclick="switchRoom('مخزون')">٤. المخزون</button>
    <button class=btn onclick="switchRoom('أصول')">٥. الأصول</button>
    <button class=btn onclick="switchRoom('قطع_غيار')">٦. قطع الغيار</button>
    <button class=btn onclick="switchRoom('زراعة')">٧. الزراعة</button>
    <hr style="border-color:#334155">
    <h3>الجسور</h3>
    <button class=btn onclick="ping('grpc')">gRPC ⚡</button>
    <button class=btn onclick="ping('arrow')">Arrow 🏹</button>
    <button class=btn onclick="ping('nats')">NATS 📡</button>
  </section>
  <section class=card>
    <h3>الكونسول</h3>
    <div class=row>
      <input id=tenant placeholder="tenant slug" value="root">
      <input id=user placeholder="username" value="founder">
      <input id=pw type=password placeholder="password">
      <button class="btn primary" style=flex:0 onclick="loginKernel()">تسجيل دخول النواة</button>
    </div>
    <div class=muted id=token>—</div>
    <hr style="border-color:#334155">
    <input id=room placeholder="اسم الغرفة" value="قيادة">
    <textarea id=payload rows=4 placeholder='{"event":"test"}'>{"event":"test"}</textarea>
    <div class=row>
      <button class=btn onclick="doWrite()">كتابة (gRPC)</button>
      <button class=btn onclick="doRead()">قراءة (gRPC)</button>
      <button class=btn onclick="doArrow()">قراءة كبيرة (Arrow)</button>
    </div>
    <hr style="border-color:#334155">
    <h3>طلب موافقة</h3>
    <input id=action placeholder="action (e.g. shell)">
    <input id=cmd placeholder='payload command e.g. "ls -la"'>
    <input id=reason placeholder="السبب">
    <button class=btn onclick="requestApprove()">طلب الموافقة</button>
    <h3>المخرجات</h3>
    <pre id=out style="background:#0b1020;padding:10px;border-radius:6px;max-height:30vh;overflow:auto;font-size:12px"></pre>
  </section>
  <section class=card>
    <h3>التدفق الحي (SSE)</h3>
    <div id=events></div>
  </section>
</div>
<script>
let KTOK = null;
const out = document.getElementById('out');
const ev  = document.getElementById('events');
function show(o){out.textContent = (typeof o==='string'?o:JSON.stringify(o,null,2)) + "\\n" + out.textContent;}
async function J(url, opts){const r=await fetch(url, opts||{}); const j=await r.json().catch(()=>({})); if(!r.ok)throw new Error(j.detail||r.statusText); return j;}
async function loginKernel(){
  const r = await fetch('http://'+location.hostname+'/api/login', {method:'POST',headers:{'content-type':'application/json'},
    body: JSON.stringify({tenant:tenant.value, username:user.value, password:pw.value})});
  const j = await r.json();
  if(!r.ok){show({err:j.detail||r.statusText});return}
  KTOK = j.access_token; document.getElementById('token').textContent = 'token: '+KTOK.slice(0,32)+'…  shard='+j.shard_key;
  show({login:'ok', tenant:j.tenant_id});
}
async function doWrite(){
  try{const j = await J('/api/room/write',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({kernel_token:KTOK, room:room.value, payload:JSON.parse(payload.value||'{}')})}); show({write:j});}catch(e){show({err:e.message})}
}
async function doRead(){
  try{const j = await J('/api/room/'+encodeURIComponent(room.value)+'?kernel_token='+encodeURIComponent(KTOK)); show({read:j});}catch(e){show({err:e.message})}
}
async function doArrow(){
  try{const tid = JSON.parse(atob(KTOK.split('.')[1])).tid;
       const j = await J('/api/arrow/room/'+encodeURIComponent(room.value)+'?tenant_id='+tid+'&limit=200');
       show({arrow:j.slice(0,5), total:j.length});}catch(e){show({err:e.message})}
}
async function ping(b){show({ping:b, status:'sent — watch event stream'})}
function switchRoom(r){room.value=r}
async function requestApprove(){
  try{const r = await J('/api/approve/request',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({action:document.getElementById('action').value, payload:{command:cmd.value}, reason:reason.value})});
    show({approval_requested:r});
    if(r.risk==='high'||r.risk==='critical'){
      const p = prompt('كلمة مرور المؤسس لتأكيد المخاطر العالية:');
      const c = await J('/api/approve/'+r.id+'/confirm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:p})});
      show({confirmed:c});
    } else {
      const c = await J('/api/approve/'+r.id+'/confirm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({})});
      show({confirmed:c});
    }
  }catch(e){show({err:e.message})}
}
const es = new EventSource('/api/stream');
es.onopen  = ()=> conn.textContent='متصل';
es.onerror = ()=> conn.textContent='منقطع';
es.onmessage = (m)=> addEvent('msg', m.data);
['hrb_audit.entry','hrb_events.approval.requested','hrb_events.room.قيادة',
 'hrb_events.room.مستندات','hrb_events.room.محاسبة','hrb_events.room.مخزون',
 'hrb_events.room.أصول','hrb_events.room.قطع_غيار','hrb_events.room.زراعة',
 'hrb_events.audit.observed'].forEach(name=> es.addEventListener(name, (e)=> addEvent(name, e.data)));
function addEvent(name, data){
  const d = document.createElement('div');
  d.className = 'event ' + (name.includes('audit')?'audit':name.includes('approval')?'approval':'');
  d.innerHTML = '<b>'+name+'</b><br><span class=muted>'+new Date().toLocaleTimeString()+'</span><br>'+(data.length>180?data.slice(0,180)+'…':data);
  ev.prepend(d);
  while(ev.children.length>80) ev.lastChild.remove();
}
</script>"""

# ── APPENDIX A — periodic Arrow re-auth (token rotation tolerant) ──
@app.on_event("startup")
async def _reauth_arrow():
    async def loop():
        while True:
            await asyncio.sleep(3600)
            try:
                app.state.arrow.authenticate(_ArrowAuth(ARROW_TOKEN))
            except Exception:
                pass
    asyncio.create_task(loop())

# ── APPENDIX B — kernel-health watchdog publishes to NATS ──
@app.on_event("startup")
async def _watchdog():
    async def loop():
        while True:
            try:
                r = await app.state.http.get("/healthz")
                ok = (r.status_code == 200)
            except Exception:
                ok = False
            try:
                await app.state.nats.publish(
                    "hrb_events.health.kernel",
                    orjson.dumps({"ok": ok, "ts": time.time()}))
            except Exception:
                pass
            await asyncio.sleep(30)
    asyncio.create_task(loop())

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=PORT, log_level="info", access_log=False)
