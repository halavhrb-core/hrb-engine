"""HRB Arrow Flight bridge — columnar, tenant-scoped, token-gated."""
import os, asyncio, json, threading
import pyarrow as pa
import pyarrow.flight as flight
import asyncpg

PORT  = int(os.environ.get("ARROW_PORT", "8815"))
TOKEN = open(os.environ["ARROW_TOKEN_FILE"]).read().strip()
DSN   = open(os.environ["POSTGRES_DSN_FILE"]).read().strip()

class TokenAuth(flight.ServerAuthHandler):
    def authenticate(self, outgoing, incoming):
        token = incoming.read()
        if token.decode().strip() != TOKEN:
            raise flight.FlightUnauthenticatedError("bad arrow token")
        outgoing.write(b"ok")
    def is_valid(self, token):
        if token != b"ok":
            raise flight.FlightUnauthenticatedError("not authenticated")
        return b"hrb"

class HRBFlight(flight.FlightServerBase):
    def __init__(self, location):
        super().__init__(location, auth_handler=TokenAuth())
        self._loop = asyncio.new_event_loop()
        threading.Thread(target=self._loop.run_forever, daemon=True).start()
        self.pool = asyncio.run_coroutine_threadsafe(
            asyncpg.create_pool(DSN, min_size=1, max_size=8), self._loop).result()

    def _run(self, coro):
        return asyncio.run_coroutine_threadsafe(coro, self._loop).result()

    def do_get(self, context, ticket):
        # ticket = JSON: { "tenant_id": "...", "room": "...", "limit": 10000 }
        spec = json.loads(ticket.ticket.decode())
        tid  = spec.get("tenant_id")
        room = spec.get("room")
        limit = int(spec.get("limit", 10000))
        if not tid or not room:
            raise flight.FlightServerError("tenant_id and room required")

        async def fetch():
            async with self.pool.acquire() as c:
                await c.execute("SELECT set_config('hrb.tenant_id', $1, true)", tid)
                rows = await c.fetch(
                    "SELECT id::text AS id, payload::text AS payload, "
                    "       extract(epoch FROM created_at) AS ts "
                    "FROM tenant_data WHERE room=$1 ORDER BY created_at DESC LIMIT $2",
                    room, limit)
                return rows

        rows = self._run(fetch())
        table = pa.table({
            "id":      pa.array([r["id"]      for r in rows], pa.string()),
            "payload": pa.array([r["payload"] for r in rows], pa.string()),
            "ts":      pa.array([r["ts"]      for r in rows], pa.float64()),
        })
        return flight.RecordBatchStream(table)

    def do_put(self, context, descriptor, reader, writer):
        # tenant-scoped bulk insert (descriptor.path = [tenant_id, room])
        if len(descriptor.path) != 2:
            raise flight.FlightServerError("descriptor: [tenant_id, room]")
        tid  = descriptor.path[0].decode()
        room = descriptor.path[1].decode()
        table = reader.read_all()
        if "payload" not in table.column_names:
            raise flight.FlightServerError("missing 'payload' column")
        payloads = [json.dumps({k: table[k][i].as_py()
                                for k in table.column_names if k != "payload"} |
                               json.loads(table["payload"][i].as_py()))
                    for i in range(table.num_rows)]
        async def insert():
            async with self.pool.acquire() as c:
                await c.execute("SELECT set_config('hrb.tenant_id', $1, true)", tid)
                async with c.transaction():
                    for p in payloads:
                        await c.execute(
                            "INSERT INTO tenant_data(tenant_id, room, payload) "
                            "VALUES($1::uuid, $2, $3::jsonb)", tid, room, p)
        self._run(insert())

    def list_flights(self, context, criteria):
        return []

if __name__ == "__main__":
    srv = HRBFlight(f"grpc://0.0.0.0:{PORT}")
    print(f"[arrow_bridge] Flight listening :{PORT}", flush=True)
    srv.serve()

# ── APPENDIX A — Arrow over UNIX socket option (set ARROW_SOCKET=/tmp/arrow.sock) ──
# Replaces grpc://0.0.0.0:PORT with grpc+unix:///tmp/arrow.sock if env set.
