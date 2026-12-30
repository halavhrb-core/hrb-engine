// Server-side only. Do not import this module into the static Office application.
import { services } from "../../apps/office/office-services.mjs";

const codes = new Set(services.map(s => s.id));
const customer = { sent:["cancelled"], reviewing:["cancelled"], needs_info:["sent","cancelled"], instructions:["closed","sent"] };
const staff = { sent:["reviewing"], reviewing:["needs_info","instructions","unavailable"] };
const fields = "id, service, prep, state, revision, created_at, modified_at";
const key = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const identity = (value,max) => typeof value === "string" && value.length <= max && /^[a-zA-Z0-9_.:@-]+$/.test(value);
function result(code,data) {
  return Response.json(data, {status:code, headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
function fail(status) { throw new OfficeError(status); }
class OfficeError extends Error { constructor(status) { super(); this.status = status; } }

async function readAction(req) {
  if (req.headers.get("x-office-action") !== "inbox" || !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || "")) fail(403);
  if (!req.body || Number(req.headers.get("content-length")) > 2048) fail(413);
  const reader = req.body.getReader();
  const bytes = new Uint8Array(2048);
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        await reader.cancel().catch(() => {});
        fail(413);
      }
      bytes.set(value,size);
      size += value.length;
    }
  } finally { reader.releaseLock(); }
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8",{ fatal:true }).decode(bytes.subarray(0,size))); }
  catch { fail(400); }
  if (!data || typeof data.id !== "string" || !key.test(data.id) || typeof data.action !== "string") fail(422);
  const names = Object.keys(data).sort().join();
  if (data.action === "send") {
    if (names !== "action,consent,id,prep,service" || data.consent !== true || !codes.has(data.service)
      || typeof data.prep !== "string" || !/^[01]{3}$/.test(data.prep)) fail(422);
  } else if (names !== "action,id,revision" || !Number.isSafeInteger(data.revision) || data.revision < 1 || data.revision > 2147483647) fail(422);
  return data;
}

/**
 * Use an authenticated Office server session resolver. The caller must verify
 * session expiry, audience, active tenant membership and permissions on each
 * request. A cookie, display fragment or client-provided ID is not a session.
 */
export function createOfficeInbox({appScope,pool,resolveSession}) {
  if (appScope !== "office" || !pool?.connect || typeof resolveSession !== "function") throw new Error("Office server dependencies required");
  const origin = "https://office.hrb.it.com";
  return async request => {
    try {
      const url = new URL(request.url);
      if (url.origin !== origin || url.pathname !== "/api/office/inbox") fail(404);
      if (request.method !== "GET" && request.method !== "POST") fail(405);
      const post = request.method === "POST";
      if ((post || request.headers.has("origin")) && request.headers.get("origin") !== origin) fail(403);
      if (request.headers.has("sec-fetch-site") && !["same-origin","none"].includes(request.headers.get("sec-fetch-site"))) fail(403);
      const actor = await resolveSession(request);
      if (!actor?.verified || actor.verified !== true) fail(401);
      const {tenantId,userId,permissions} = actor;
      if (actor.scope !== "office" || !identity(tenantId,64) || !identity(userId,256) || !Array.isArray(permissions)) fail(403);
      if (![...url.searchParams.keys()].every(k => k === "mode" || (!post && k === "offset"))
        || url.searchParams.getAll("mode").length > 1 || url.searchParams.getAll("offset").length > 1) fail(400);
      const mode = url.searchParams.get("mode") ?? "mine";
      if (!["mine","manage"].includes(mode)) fail(400);
      const manager = mode === "manage";
      if (!permissions.includes(manager ? "office.inbox.manage" : "office.inbox.self")) fail(403);
      const offset = url.searchParams.get("offset") ?? "0";
      if (!/^(0|[1-9][0-9]{0,5})$/.test(offset)) fail(400);
      const input = post ? await readAction(request) : null;
      if (input?.action === "send" && manager) fail(403);
      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        await db.query("SELECT set_config('hrb_office.tenant',$1,true),set_config('hrb_office.actor',$2,true),set_config('hrb_office.staff',$3,true)", [tenantId,userId,manager?"yes":"no"]);
        let response;
        if (!input) {
          const {rows} = await db.query("SELECT "+fields+" FROM hrb_office.inbox WHERE tenant_id=$1 AND (($3::boolean AND customer_id<>$2) OR (NOT $3::boolean AND customer_id=$2)) ORDER BY modified_at DESC,id LIMIT 31 OFFSET $4",[tenantId,userId,manager,Number(offset)]);
          response = result(200,{rows:rows.slice(0,30),more:rows.length>30});
        } else {
          const {id,action} = input;
          let record, changed = true, status = 200;
          if (action === "send") {
            const {service,prep} = input;
            const {rows} = await db.query("INSERT INTO hrb_office.inbox(tenant_id,id,customer_id,service,prep,state) VALUES ($1,$2,$3,$4,$5,'sent') ON CONFLICT (tenant_id,id) DO NOTHING RETURNING "+fields,[tenantId,id,userId,service,prep]);
            record = rows[0];
            if (!record) {
              const existing = await db.query("SELECT "+fields+" FROM hrb_office.inbox WHERE tenant_id=$1 AND id=$2 AND customer_id=$3 AND service=$4 AND prep=$5",[tenantId,id,userId,service,prep]);
              record = existing.rows[0];
              if (!record) fail(409);
              changed = false;
            } else status = 201;
          } else {
            const {rows} = await db.query("SELECT state,revision,customer_id FROM hrb_office.inbox WHERE tenant_id=$1 AND id=$2 AND ($3::boolean OR customer_id=$4) FOR UPDATE",[tenantId,id,manager,userId]);
            if (!rows[0]) fail(404);
            if (manager && rows[0].customer_id === userId) fail(403);
            const map = manager ? staff : customer;
            if (rows[0].revision !== input.revision || !map[rows[0].state]?.includes(action)) fail(409);
            const update = await db.query("UPDATE hrb_office.inbox SET state=$1,revision=revision+1,modified_at=now() WHERE tenant_id=$2 AND id=$3 AND revision=$4 RETURNING "+fields,[action,tenantId,id,input.revision]);
            record = update.rows[0];
            if (!record) fail(409);
          }
          if (changed) await db.query("INSERT INTO hrb_office.history(tenant_id,id,revision,actor_id,state) VALUES ($1,$2,$3,$4,$5)", [tenantId,id,record.revision,userId,record.state]);
          response = result(status,record);
        }
        await db.query("COMMIT");
        return response;
      } catch (error) {
        await db.query("ROLLBACK").catch(() => {});
        throw error;
      } finally { db.release(); }
    } catch(error) {
      const status = error instanceof OfficeError ? error.status : 503;
      return result(status,{error:"OFFICE_INBOX_"+status});
    }
  };
}
