"""HRB gRPC bridge — synchronous, mTLS, proxies the kernel."""
import os, asyncio, json, signal
import grpc
from grpc_health.v1 import health, health_pb2_grpc, health_pb2
import httpx

import kernel_pb2 as pb
import kernel_pb2_grpc as pbg

PORT       = int(os.environ.get("GRPC_PORT", "50051"))
KERNEL_URL = os.environ.get("KERNEL_URL", "http://kernel:8080")
CA   = os.environ["GRPC_TLS_CA"]
CRT  = os.environ["GRPC_TLS_CERT"]
KEY  = os.environ["GRPC_TLS_KEY"]

class KernelServicer(pbg.KernelServicer):
    def __init__(self):
        self.http = httpx.AsyncClient(base_url=KERNEL_URL, timeout=15.0)

    async def Health(self, req, ctx):
        try:
            r = await self.http.get("/healthz")
            return pb.HealthResp(status="ok" if r.status_code == 200 else "degraded")
        except Exception:
            return pb.HealthResp(status="down")

    async def VerifyToken(self, req, ctx):
        r = await self.http.get("/api/whoami",
                                headers={"Authorization": f"Bearer {req.token}"})
        if r.status_code != 200:
            return pb.VerifyTokenResp(valid=False, error=r.text)
        d = r.json()
        return pb.VerifyTokenResp(
            valid=True, tenant_id=d.get("tid",""), principal_id=d.get("sub",""),
            roles=d.get("rol", []), shard_key=int(d.get("shd", 0)))

    async def RoomWrite(self, req, ctx):
        r = await self.http.post(
            "/api/rooms/write",
            headers={"Authorization": f"Bearer {req.token}"},
            json={"room": req.room, "payload": json.loads(req.payload_json or b"{}")})
        if r.status_code >= 400:
            ctx.set_code(grpc.StatusCode.PERMISSION_DENIED)
            ctx.set_details(r.text)
            return pb.RoomWriteResp()
        d = r.json()
        return pb.RoomWriteResp(id=d.get("id",""), audit_hash="")

    async def RoomRead(self, req, ctx):
        r = await self.http.get(
            f"/api/rooms/{req.room}",
            params={"limit": req.limit or 100},
            headers={"Authorization": f"Bearer {req.token}"})
        if r.status_code >= 400:
            ctx.set_code(grpc.StatusCode.PERMISSION_DENIED)
            ctx.set_details(r.text)
            return pb.RoomReadResp()
        return pb.RoomReadResp(items_json=[json.dumps(x) for x in r.json()])

    async def ShardOf(self, req, ctx):
        r = await self.http.get(f"/api/distribution/shard/{req.key}",
                                headers={"Authorization": ctx.invocation_metadata_dict().get(
                                    "authorization", "") if hasattr(ctx, "invocation_metadata_dict") else ""})
        if r.status_code >= 400:
            ctx.set_code(grpc.StatusCode.UNAUTHENTICATED); ctx.set_details(r.text)
            return pb.ShardResp()
        d = r.json()
        return pb.ShardResp(shard_key=d["shard_key"], node_id=d.get("node_id",""))

    async def Audit(self, req, ctx):
        # Audit entries flow through the kernel's own HTTP endpoint via NATS
        return pb.AuditResp(audit_hash="")

async def serve():
    server = grpc.aio.server()
    pbg.add_KernelServicer_to_server(KernelServicer(), server)
    hsvc = health.HealthServicer()
    health_pb2_grpc.add_HealthServicer_to_server(hsvc, server)
    hsvc.set("hrb.Kernel", health_pb2.HealthCheckResponse.SERVING)

    with open(CA, "rb") as f: ca = f.read()
    with open(CRT, "rb") as f: crt = f.read()
    with open(KEY, "rb") as f: key = f.read()
    creds = grpc.ssl_server_credentials(
        [(key, crt)], root_certificates=ca, require_client_auth=True)
    server.add_secure_port(f"0.0.0.0:{PORT}", creds)
    await server.start()
    print(f"[grpc_bridge] mTLS listening :{PORT}", flush=True)

    stop = asyncio.Event()
    loop = asyncio.get_event_loop()
    for s in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(s, stop.set)
    await stop.wait()
    await server.stop(grace=5)

if __name__ == "__main__":
    asyncio.run(serve())

# ── APPENDIX A — kernel /api/whoami shim if missing ──
# The kernel exposes claims directly; this comment documents the contract.
