import crypto from "crypto";
import { Router, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";

export const projectSyncRouter = Router();

const eventSchema = z.object({
  event_id: z.string().min(1).max(128),
  client_id: z.string().min(1).max(128),
  project_id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  source: z.enum(["chatgpt", "hrb", "github", "n8n", "import", "other"]),
  source_id: z.string().min(1).max(256),
  content_type: z.string().min(1).max(128),
  file_id: z.string().nullable().optional(),
  file_hash: z.string().regex(/^[a-fA-F0-9]{64}$/).nullable().optional(),
  storage_url: z.string().nullable().optional(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }).nullable().optional(),
  version: z.number().int().positive().default(1),
  verification_status: z.enum(["verified", "unverified", "rejected"]).default("unverified"),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

function safeEqual(a: string, b: string) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function authenticate(req: Request, rawBody: string) {
  const secret = process.env.HRB_PROJECT_SYNC_SECRET;
  if (!secret) return { ok: false, status: 503, reason: "project_sync_not_configured" };
  const timestamp = String(req.header("x-hrb-timestamp") || "");
  const signature = String(req.header("x-hrb-signature") || "");
  const ts = Date.parse(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60_000) {
    return { ok: false, status: 401, reason: "stale_or_invalid_timestamp" };
  }
  const expected = crypto.createHmac("sha256", secret).update(timestamp + "." + rawBody).digest("hex");
  if (!safeEqual(signature, expected)) return { ok: false, status: 401, reason: "invalid_signature" };
  return { ok: true, status: 200, reason: "ok" };
}

function literal(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return "'" + String(value).replace(/'/g, "''") + "'";
}

projectSyncRouter.post("/events", async (req: Request, res: Response) => {
  const rawBody = JSON.stringify(req.body ?? {});
  const auth = authenticate(req, rawBody);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.reason });

  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "invalid_event", issues: parsed.error.issues });

  const e = parsed.data;
  const projectId = Number(e.project_id);
  const db = await getDb();
  if (!db) return res.status(503).json({ error: "database_unavailable" });

  const projectCheck = await db.execute(sql.raw(
    `SELECT id,name FROM projects WHERE id=${literal(projectId)} LIMIT 1`
  )) as any;
  const project = projectCheck?.rows?.[0] ?? projectCheck?.[0]?.[0];
  if (!project) return res.status(404).json({ error: "project_not_found" });

  const existing = await db.execute(sql.raw(
    `SELECT id,sync_status FROM project_sync_items WHERE tenant_id='default' AND event_id=${literal(e.event_id)} LIMIT 1`
  )) as any;
  const duplicate = existing?.rows?.[0] ?? existing?.[0]?.[0];
  if (duplicate) return res.status(200).json({ accepted: true, duplicate: true, event_id: e.event_id, item_id: duplicate.id });

  const metadata = JSON.stringify(e.metadata ?? {});
  await db.execute(sql.raw(`
    INSERT INTO project_sync_items
      (tenant_id,client_id,project_id,source,source_id,event_id,content_type,file_id,file_hash,storage_url,content_metadata,verification_status,sync_status,version,attempt_count,created_at,updated_at)
    VALUES
      ('default',${literal(e.client_id)},${literal(projectId)},${literal(e.source)},${literal(e.source_id)},${literal(e.event_id)},${literal(e.content_type)},${literal(e.file_id)},${literal(e.file_hash)},${literal(e.storage_url)},${literal(metadata)}::jsonb,${literal(e.verification_status)},'accepted',${literal(e.version)},0,${literal(e.created_at)}::timestamp,COALESCE(${literal(e.updated_at)}::timestamp,now()))
    ON CONFLICT (tenant_id,event_id) DO NOTHING
  `));

  await db.execute(sql.raw(`
    INSERT INTO project_sync_audit
      (tenant_id,event_id,client_id,project_id,source,action,outcome,correlation_id,details)
    VALUES
      ('default',${literal(e.event_id)},${literal(e.client_id)},${literal(projectId)},${literal(e.source)},'ingest','accepted',${literal(String(req.header("x-correlation-id") || e.event_id))},${literal(JSON.stringify({ verification_status: e.verification_status }))}::jsonb)
  `));

  return res.status(202).json({ accepted: true, duplicate: false, event_id: e.event_id, project_id: projectId });
});

projectSyncRouter.get("/health", (_req, res) => {
  res.json({ service: "project-sync", status: "ok", auth: "hmac-sha256", version: 1 });
});
