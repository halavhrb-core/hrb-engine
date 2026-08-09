"""HRB Kernel — identity · isolation · distribution · audit ledger."""
import os, json, hashlib, asyncio, base64, secrets
from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
from typing import Optional

import asyncpg
import httpx
import jwt as pyjwt
import nats
import orjson
import uvicorn
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import FastAPI, Header, HTTPException, Request, Depends
from fastapi.responses import ORJSONResponse, PlainTextResponse
from pydantic import BaseModel, Field

# ─── secrets / config ────────────────────────────────────────────
def read_file(env_key, default=""):
    p = os.environ.get(env_key)
    if p and os.path.isfile(p):
        return open(p).read().strip()
    return default

DSN          = read_file("POSTGRES_DSN_FILE") or os.environ.get("POSTGRES_DSN", "")
JWT_KEY      = read_file("JWT_SIGNING_KEY_FILE") or os.environ.get("JWT_SIGNING_KEY", "")
NATS_URL     = os.environ.get("NATS_URL", "nats://nats:4222")
NATS_USER    = os.environ.get("NATS_USER", "hrb")
NATS_PASS    = read_file("NATS_PASSWORD_FILE")
BAO_ADDR     = os.environ.get("OPENBAO_ADDR", "http://openbao:8200")
BAO_TOKEN    = read_file("OPENBAO_TOKEN_FILE")
ARROW_BRIDGE = os.environ.get("ARROW_BRIDGE", "arrow_bridge:8815")
ARROW_TOKEN  = read_file("ARROW_TOKEN_FILE")
PORT         = int(os.environ.get("KERNEL_PORT", "8080"))

ph = PasswordHasher(time_cost=3, memory_cost=64*1024, parallelism=2)

# ─── lifespan ────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await asyncpg.create_pool(DSN, min_size=2, max_size=20)
    app.state.nats = await nats.connect(NATS_URL, user=NATS_USER, password=NATS_PASS)
    app.state.js   = app.state.nats.jetstream()
    for stream in ("HRB_AUDIT", "HRB_EVENTS"):
        try:
            await app.state.js.add_stream(name=stream, subjects=[f"{stream.lower()}.>"])
        except Exception:
            pass
    app.state.bao = httpx.AsyncClient(
        base_url=BAO_ADDR, headers={"X-Vault-Token": BAO_TOKEN}, timeout=5.0)
    await ensure_root_principal(app.state.pool)
    yield
    await app.state.bao.aclose()
    await app.state.nats.drain()
    await app.state.pool.close()

app = FastAPI(default_response_class=ORJSONResponse, lifespan=lifespan)

# ─── identity ────────────────────────────────────────────────────
async def ensure_root_principal(pool):
    async with pool.acquire() as c:
        row = await c.fetchrow("SELECT tenant_id FROM tenants WHERE slug='root'")
        if not row:
            return
        exists = await c.fetchval(
            "SELECT 1 FROM principals WHERE tenant_id=$1 AND username='founder'",
            row["tenant_id"])
        if not exists:
            pw = os.environ.get("FOUNDER_PASSWORD") or secrets.token_urlsafe(16)
            await c.execute(
                "INSERT INTO principals(tenant_id,username,pw_hash,roles) "
                "VALUES($1,'founder',$2,$3)",
                row["tenant_id"], ph.hash(pw), ["founder", "admin"])
            print(f"[kernel] founder password (root tenant): {pw}", flush=True)

class LoginIn(BaseModel):
    tenant: str
    username: str
    password: str

class TokenOut(BaseModel):
    access_token: str
    tenant_id: str
    principal_id: str
    shard_key: int

@app.post("/api/login", response_model=TokenOut)
async def login(body: LoginIn, request: Request):
    async with request.app.state.pool.acquire() as c:
        row = await c.fetchrow(
            "SELECT p.principal_id, p.pw_hash, p.roles, t.tenant_id, t.shard_key "
            "FROM principals p JOIN tenants t USING(tenant_id) "
            "WHERE t.slug=$1 AND p.username=$2 AND t.status='active'",
            body.tenant, body.username)
        if not row:
            await audit(request.app, None, None, "http", "login", "principal", "denied",
                        {"reason":"unknown","tenant":body.tenant,"user":body.username})
            raise HTTPException(401, "bad credentials")
        try:
            ph.verify(row["pw_hash"], body.password)
        except VerifyMismatchError:
            await audit(request.app, str(row["tenant_id"]), str(row["principal_id"]),
                        "http", "login", "principal", "denied", {"reason":"bad_password"})
            raise HTTPException(401, "bad credentials")
        if ph.check_needs_rehash(row["pw_hash"]):
            await c.execute("UPDATE principals SET pw_hash=$1 WHERE principal_id=$2",
                            ph.hash(body.password), row["principal_id"])
        await c.execute("UPDATE principals SET last_login_at=NOW() WHERE principal_id=$1",
                        row["principal_id"])
    now = datetime.now(timezone.utc)
    claims = {
        "sub": str(row["principal_id"]),
        "tid": str(row["tenant_id"]),
        "shd": row["shard_key"],
        "rol": row["roles"],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=8)).timestamp()),
        "iss": "hrb-kernel",
    }
    tok = pyjwt.encode(claims, JWT_KEY, algorithm="HS256")
    await audit(request.app, str(row["tenant_id"]), str(row["principal_id"]),
                "http", "login", "principal", "accepted", {})
    return TokenOut(access_token=tok, tenant_id=str(row["tenant_id"]),
                    principal_id=str(row["principal_id"]), shard_key=row["shard_key"])

@app.get("/api/whoami")
async def whoami(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing token")
    try:
        claims = pyjwt.decode(authorization[7:], JWT_KEY,
                              algorithms=["HS256"], issuer="hrb-kernel")
    except pyjwt.PyJWTError as e:
        raise HTTPException(401, f"bad token: {e}")
    return claims

async def require_principal(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing token")
    try:
        claims = pyjwt.decode(authorization[7:], JWT_KEY,
                              algorithms=["HS256"], issuer="hrb-kernel")
    except pyjwt.PyJWTError as e:
        raise HTTPException(401, f"bad token: {e}")
    return claims

# ─── isolation ───────────────────────────────────────────────────
@asynccontextmanager
async def tenant_conn(pool, tenant_id: str):
    """Acquire a pooled connection bound to the tenant for RLS."""
    async with pool.acquire() as conn:
        await conn.execute("SELECT set_config('hrb.tenant_id', $1, true)", tenant_id)
        try:
            yield conn
        finally:
            await conn.execute("SELECT set_config('hrb.tenant_id', '', true)")

class WriteIn(BaseModel):
    room: str = Field(min_length=1, max_length=64)
    payload: dict

@app.post("/api/rooms/write")
async def room_write(body: WriteIn, request: Request,
                     claims: dict = Depends(require_principal)):
    async with tenant_conn(request.app.state.pool, claims["tid"]) as c:
        rid = await c.fetchval(
            "INSERT INTO tenant_data(tenant_id, room, payload) "
            "VALUES($1::uuid,$2,$3::jsonb) RETURNING id",
            claims["tid"], body.room, json.dumps(body.payload))
    await audit(request.app, claims["tid"], claims["sub"],
                "http", "write", f"room:{body.room}", "accepted", {"id": str(rid)})
    await request.app.state.js.publish(
        f"hrb_events.room.{body.room}",
        orjson.dumps({"tenant": claims["tid"], "id": str(rid), "payload": body.payload}))
    return {"id": str(rid)}

@app.get("/api/rooms/{room}")
async def room_read(room: str, request: Request,
                    claims: dict = Depends(require_principal), limit: int = 100):
    async with tenant_conn(request.app.state.pool, claims["tid"]) as c:
        rows = await c.fetch(
            "SELECT id, payload, created_at FROM tenant_data "
            "WHERE room=$1 ORDER BY created_at DESC LIMIT $2", room, min(limit, 1000))
    return [{"id": str(r["id"]), "payload": r["payload"],
             "created_at": r["created_at"].isoformat()} for r in rows]

# ─── distribution ────────────────────────────────────────────────
def shard_of(key: str, num_shards: int = 4) -> int:
    return int(hashlib.blake2s(key.encode(), digest_size=4).hexdigest(), 16) % num_shards

@app.get("/api/distribution/shard/{key}")
async def shard_lookup(key: str, request: Request,
                       claims: dict = Depends(require_principal)):
    sk = shard_of(key)
    async with request.app.state.pool.acquire() as c:
        row = await c.fetchrow("SELECT node_id FROM shards WHERE shard_key=$1", sk)
    return {"key": key, "shard_key": sk, "node_id": row["node_id"] if row else None}

# ─── audit (hash-chained ledger) ─────────────────────────────────
_audit_lock = asyncio.Lock()

async def audit(app, tenant_id, principal_id, bridge, action,
                resource, status, detail):
    async with _audit_lock:
        async with app.state.pool.acquire() as c:
            prev = await c.fetchval(
                "SELECT self_hash FROM audit_log ORDER BY audit_id DESC LIMIT 1") or ""
            body = orjson.dumps({
                "t": tenant_id, "p": principal_id, "b": bridge, "a": action,
                "r": resource, "s": status, "d": detail, "ts": datetime.now(timezone.utc).isoformat()
            })
            self_hash = hashlib.sha256(prev.encode() + body).hexdigest()
            await c.execute(
                "INSERT INTO audit_log(tenant_id, principal_id, bridge, action, resource, "
                "status, detail, prev_hash, self_hash) "
                "VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7::jsonb,$8,$9)",
                tenant_id, principal_id, bridge, action, resource, status,
                orjson.dumps(detail).decode(), prev, self_hash)
        try:
            await app.state.js.publish(
                "hrb_audit.entry",
                orjson.dumps({"hash": self_hash, "prev": prev, "body": json.loads(body)}))
        except Exception:
            pass
        return self_hash

@app.get("/api/audit/verify")
async def audit_verify(request: Request, claims: dict = Depends(require_principal)):
    if "admin" not in claims.get("rol", []) and "founder" not in claims.get("rol", []):
        raise HTTPException(403, "admin only")
    broken = []
    prev = ""
    async with request.app.state.pool.acquire() as c:
        async for r in c.cursor(
            "SELECT audit_id, bridge, action, resource, status, detail, "
            "       prev_hash, self_hash, created_at, tenant_id, principal_id "
            "FROM audit_log ORDER BY audit_id"):
            body = orjson.dumps({
                "t": str(r["tenant_id"]) if r["tenant_id"] else None,
                "p": str(r["principal_id"]) if r["principal_id"] else None,
                "b": r["bridge"], "a": r["action"], "r": r["resource"],
                "s": r["status"], "d": r["detail"], "ts": r["created_at"].isoformat()
            })
            calc = hashlib.sha256(prev.encode() + body).hexdigest()
            if calc != r["self_hash"] or prev != r["prev_hash"]:
                broken.append(r["audit_id"])
            prev = r["self_hash"]
    return {"ok": len(broken) == 0, "broken_ids": broken}

# ─── OpenBao passthrough (kernel-scoped) ─────────────────────────
@app.get("/api/vault/{path:path}")
async def vault_read(path: str, request: Request,
                     claims: dict = Depends(require_principal)):
    if "admin" not in claims.get("rol", []) and "founder" not in claims.get("rol", []):
        raise HTTPException(403, "admin only")
    r = await request.app.state.bao.get(f"/v1/hrb/data/{path}")
    if r.status_code == 404:
        raise HTTPException(404, "not found")
    r.raise_for_status()
    await audit(request.app, claims["tid"], claims["sub"],
                "http", "vault.read", f"hrb/{path}", "accepted", {})
    return r.json().get("data", {}).get("data", {})

# ─── health ──────────────────────────────────────────────────────
@app.get("/healthz", response_class=PlainTextResponse)
async def healthz():
    return "ok"

@app.get("/metrics", response_class=PlainTextResponse)
async def metrics(request: Request):
    async with request.app.state.pool.acquire() as c:
        tenants = await c.fetchval("SELECT COUNT(*) FROM tenants")
        principals = await c.fetchval("SELECT COUNT(*) FROM principals")
        audits = await c.fetchval("SELECT COUNT(*) FROM audit_log")
    return (f"hrb_tenants {tenants}\nhrb_principals {principals}\n"
            f"hrb_audit_entries {audits}\n")

# ─── APPENDIX A — periodic shard heartbeat (self-healing distribution) ──
@app.on_event("startup")
async def _appendix_heartbeat():
    async def beat():
        while True:
            try:
                async with app.state.pool.acquire() as c:
                    await c.execute(
                        "UPDATE shards SET last_seen_at=NOW() WHERE node_id='kernel-local'")
            except Exception:
                pass
            await asyncio.sleep(15)
    asyncio.create_task(beat())

# ─── APPENDIX B — graceful NATS reconnect callback ──────────────
@app.on_event("startup")
async def _appendix_nats_resub():
    async def _on_audit(msg):
        # mirror audit entries into a tail topic for downstream observers
        try:
            await app.state.nats.publish("hrb_events.audit.tail", msg.data)
        except Exception:
            pass
    try:
        await app.state.nats.subscribe("hrb_audit.entry", cb=_on_audit)
    except Exception:
        pass

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=PORT, log_level="info", access_log=False)
