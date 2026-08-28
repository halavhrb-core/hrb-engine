import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "./db";
import { assertLegalDataAdmission } from "./_core/legalDataAdmission";

type PartnerAuth = { apiKeyId: number; tenantId: string; scopes: Set<string>; rateLimit: number; sponsorUserId: number };
type PartnerRequest = Request & { partnerAuth?: PartnerAuth };
type UsageOutcome = "ACCEPTED" | "REJECTED" | "RATE_LIMITED" | "VALIDATION_FAILED";

const observationInput = z.object({
  siteId: z.string().uuid(), zoneId: z.string().uuid().optional(),
  sourceClass: z.enum(["PHYSICAL", "INVENTORY", "POS", "ACCOUNTING", "RECEIPT", "TRANSFER", "CAMERA_EVENT", "SIGNED_EXPORT"]),
  skuRef: z.string().trim().min(1).max(160), quantity: z.number().finite().optional(), sourceDisplayValue: z.string().trim().max(96).optional(),
  sourceReference: z.string().trim().min(1).max(512), evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i), observedAt: z.string().datetime(), note: z.string().trim().max(1000).optional(),
}).strict();
const connectorHealthInput = z.object({
  contractId: z.string().uuid(), healthStatus: z.enum(["READ_OK", "DEGRADED", "FAILED"]),
  capabilityScopes: z.array(z.string().trim().min(1).max(96)).max(64), evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i), observedAt: z.string().datetime(),
}).strict();

function sha(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function normalizeScopes(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value !== "string") return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []; }
  catch { return value.split(",").map(item => item.trim()).filter(Boolean); }
}
async function dbOrFail(res: Response) {
  const db = await getDb(); if (!db) { res.status(503).json({ ok: false, error: "DATABASE_UNAVAILABLE" }); return null; } return db;
}
function bearer(req: Request): string | null {
  const match = /^Bearer\s+(hrb_[A-Za-z0-9_-]{20,160})$/i.exec((req.get("authorization") ?? "").trim()); return match?.[1] ?? null;
}
function requestDigest(req: PartnerRequest): string { return sha([req.method, req.path, JSON.stringify(req.body ?? null)].join("|")); }
async function insertUsage(executor: any, req: PartnerRequest, requiredScope: string, closureId: string | null, outcome: UsageOutcome) {
  const auth = req.partnerAuth; if (!auth) throw new Error("PARTNER_AUDIT_CONTEXT_MISSING");
  await executor.execute(sql`
    INSERT INTO retail_closure_partner_api_usage
      (usage_id,tenant_id,api_key_id,closure_id,required_scope,request_digest,http_method,endpoint,outcome)
    VALUES (${randomUUID()},${auth.tenantId},${auth.apiKeyId},${closureId}::uuid,${requiredScope},${requestDigest(req)},${req.method},${req.path.slice(0,160)},${outcome})
  `);
}
async function auditedReject(req: PartnerRequest, res: Response, requiredScope: string, closureId: string | null, outcome: Exclude<UsageOutcome, "ACCEPTED">, status: number, error: string, extra: Record<string, unknown> = {}) {
  try {
    const db = await getDb(); if (!db || !req.partnerAuth) throw new Error("PARTNER_AUDIT_UNAVAILABLE");
    await insertUsage(db, req, requiredScope, closureId, outcome); res.status(status).json({ ok: false, error, ...extra });
  } catch { res.status(503).json({ ok: false, error: "PARTNER_AUDIT_UNAVAILABLE" }); }
}

async function authenticatePartner(req: PartnerRequest, res: Response, next: NextFunction) {
  const rawKey = bearer(req); if (!rawKey) { res.status(401).json({ ok: false, error: "PARTNER_API_KEY_REQUIRED" }); return; }
  const db = await dbOrFail(res); if (!db) return;
  // The grant, not arbitrary api_keys.scopes text, is the external authority.
  // A tenant user may create an api_keys row, but it is unusable here until a
  // Business Owner creates the active retail_partner_key_grants receipt.
  const result = await db.execute(sql`
    SELECT k.id,k.tenant_id,k.provider,
           g.allowed_scopes AS granted_scopes,
           LEAST(k.rate_limit,g.requests_per_minute) AS effective_rate_limit,
           g.granted_by
    FROM api_keys k
    JOIN retail_partner_key_grants g ON g.tenant_id=k.tenant_id AND g.api_key_id=k.id
    WHERE k.key_hash=${sha(rawKey)} AND k.is_active=true AND k.provider='hrb-partner'
      AND (k.expires_at IS NULL OR k.expires_at > now())
      AND g.status='ACTIVE' AND g.valid_from <= now() AND g.expires_at > now()
    LIMIT 1
  `);
  const row = result.rows[0] as { id?: unknown; tenant_id?: unknown; provider?: unknown; granted_scopes?: unknown; effective_rate_limit?: unknown; granted_by?: unknown } | undefined;
  const apiKeyId = Number(row?.id); const sponsorUserId = Number(row?.granted_by); const tenantId = String(row?.tenant_id ?? "");
  if (!row || !Number.isInteger(apiKeyId) || apiKeyId <= 0 || !tenantId || !Number.isInteger(sponsorUserId) || sponsorUserId <= 0) {
    res.status(401).json({ ok: false, error: "PARTNER_API_KEY_INVALID_OR_UNGRANTED" }); return;
  }
  const rateLimit = Math.min(Math.max(Number(row.effective_rate_limit) || 60, 1), 1000);
  req.partnerAuth = { apiKeyId, tenantId, scopes: new Set(normalizeScopes(row.granted_scopes)), rateLimit, sponsorUserId };
  try { await assertLegalDataAdmission(tenantId); }
  catch { await auditedReject(req, res, "legal_data_admission", null, "REJECTED", 412, "LEGAL_DATA_ADMISSION_REQUIRED"); return; }
  const recent = await db.execute(sql`
    SELECT count(*)::int AS request_count FROM retail_closure_partner_api_usage
    WHERE tenant_id=${tenantId} AND api_key_id=${apiKeyId} AND created_at > now()-interval '1 minute'
  `);
  if (Number((recent.rows[0] as { request_count?: unknown } | undefined)?.request_count ?? 0) >= rateLimit) {
    await auditedReject(req, res, "rate_limit", null, "RATE_LIMITED", 429, "PARTNER_RATE_LIMITED", { windowSeconds: 60 }); return;
  }
  await db.execute(sql`UPDATE api_keys SET last_used_at=now() WHERE tenant_id=${tenantId} AND id=${apiKeyId}`); next();
}

async function requireScope(req: PartnerRequest, res: Response, scope: string, closureId: string | null): Promise<PartnerAuth | null> {
  const auth = req.partnerAuth;
  if (!auth || !auth.scopes.has(scope)) {
    if (auth) await auditedReject(req, res, scope, closureId, "REJECTED", 403, "PARTNER_SCOPE_REQUIRED", { requiredScope: scope });
    else res.status(401).json({ ok: false, error: "PARTNER_API_KEY_REQUIRED" });
    return null;
  }
  return auth;
}
async function closureExists(tenantId: string, closureId: string): Promise<boolean> {
  const db = await getDb(); if (!db) return false;
  return Boolean((await db.execute(sql`SELECT 1 FROM retail_closure_sessions WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid LIMIT 1`)).rows[0]);
}

export function registerRetailPartnerRoutes(app: Express) {
  app.use("/api/partners/retail-closure", express.json({ limit: "256kb", strict: true }), authenticatePartner);

  app.get("/api/partners/retail-closure/:closureId/tasks", async (rawReq: Request, res: Response) => {
    const req = rawReq as PartnerRequest; const closureId = String(req.params.closureId ?? "");
    if (!z.string().uuid().safeParse(closureId).success) { await auditedReject(req, res, "retail_closure:tasks:read", null, "VALIDATION_FAILED", 400, "INVALID_CLOSURE_ID"); return; }
    const auth = await requireScope(req, res, "retail_closure:tasks:read", closureId); if (!auth) return;
    const db = await dbOrFail(res); if (!db) return;
    if (!(await closureExists(auth.tenantId, closureId))) { await auditedReject(req, res, "retail_closure:tasks:read", closureId, "REJECTED", 404, "CLOSURE_NOT_FOUND"); return; }
    const result = await db.execute(sql`
      SELECT t.task_id,t.site_id,t.zone_id,t.team_key,t.task_type,t.evidence_required,t.status,
             s.site_ref,s.site_type,s.display_name,z.zone_ref,z.zone_type,z.aisle_ref,z.bay_ref,z.shelf_ref,z.position_ref
      FROM retail_closure_tasks t
      JOIN retail_closure_sites s ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
      LEFT JOIN retail_closure_zones z ON z.tenant_id=t.tenant_id AND z.closure_id=t.closure_id AND z.site_id=t.site_id AND z.zone_id=t.zone_id
      WHERE t.tenant_id=${auth.tenantId} AND t.closure_id=${closureId}::uuid
      ORDER BY t.status,t.team_key,s.site_ref,z.zone_ref NULLS FIRST LIMIT 5000
    `);
    try { await insertUsage(db, req, "retail_closure:tasks:read", closureId, "ACCEPTED"); res.json({ ok: true, closureId, tasks: result.rows, tenantIdExposed: false }); }
    catch { res.status(503).json({ ok: false, error: "PARTNER_AUDIT_UNAVAILABLE" }); }
  });

  app.post("/api/partners/retail-closure/:closureId/observations", async (rawReq: Request, res: Response) => {
    const req = rawReq as PartnerRequest; const closureId = String(req.params.closureId ?? ""); const parsed = observationInput.safeParse(req.body);
    if (!z.string().uuid().safeParse(closureId).success || !parsed.success) {
      await auditedReject(req, res, "retail_closure:observations:write", z.string().uuid().safeParse(closureId).success ? closureId : null, "VALIDATION_FAILED", 400, "INVALID_OBSERVATION"); return;
    }
    const auth = await requireScope(req, res, "retail_closure:observations:write", closureId); if (!auth) return;
    const db = await dbOrFail(res); if (!db) return;
    if (!(await closureExists(auth.tenantId, closureId))) { await auditedReject(req, res, "retail_closure:observations:write", closureId, "REJECTED", 404, "CLOSURE_NOT_FOUND"); return; }
    const input = parsed.data; const observedAt = new Date(input.observedAt);
    if (observedAt.getTime() > Date.now() + 300_000 || (input.quantity === undefined && !input.sourceDisplayValue)) {
      await auditedReject(req, res, "retail_closure:observations:write", closureId, "VALIDATION_FAILED", 400, "INVALID_OBSERVATION_VALUE_OR_TIME"); return;
    }
    if (!(await db.execute(sql`SELECT 1 FROM retail_closure_sites WHERE tenant_id=${auth.tenantId} AND closure_id=${closureId}::uuid AND site_id=${input.siteId}::uuid LIMIT 1`)).rows[0]) {
      await auditedReject(req, res, "retail_closure:observations:write", closureId, "REJECTED", 404, "SITE_NOT_FOUND"); return;
    }
    if (input.zoneId && !(await db.execute(sql`SELECT 1 FROM retail_closure_zones WHERE tenant_id=${auth.tenantId} AND closure_id=${closureId}::uuid AND site_id=${input.siteId}::uuid AND zone_id=${input.zoneId}::uuid LIMIT 1`)).rows[0]) {
      await auditedReject(req, res, "retail_closure:observations:write", closureId, "REJECTED", 404, "ZONE_NOT_FOUND"); return;
    }
    const sourceReferenceHash = sha(input.sourceReference); const evidenceHash = input.evidenceHash.toLowerCase();
    const observationKey = sha([closureId,input.siteId,input.zoneId ?? "SITE",input.sourceClass,input.skuRef,sourceReferenceHash,evidenceHash].join("|"));
    try {
      const actual = await db.transaction(async (tx: any) => {
        const observationId = randomUUID();
        const inserted = await tx.execute(sql`
          INSERT INTO retail_closure_observations
            (observation_id,tenant_id,closure_id,site_id,zone_id,observation_key,source_class,truth_status,sku_ref,quantity,source_display_value,source_reference_hash,source_observed_at,evidence_hash,note,created_by,actor_api_key_id)
          VALUES (${observationId},${auth.tenantId},${closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,${observationKey},${input.sourceClass},'OBSERVED',${input.skuRef},${input.quantity ?? null},${input.sourceDisplayValue ?? null},${sourceReferenceHash},${input.observedAt}::timestamptz,${evidenceHash},${input.note ?? null},${auth.sponsorUserId},${auth.apiKeyId})
          ON CONFLICT (tenant_id,closure_id,observation_key) DO NOTHING RETURNING observation_id
        `);
        const id = (inserted.rows[0] as { observation_id?: string } | undefined)?.observation_id ?? null;
        await insertUsage(tx, req, "retail_closure:observations:write", closureId, "ACCEPTED"); return id;
      });
      res.status(actual ? 201 : 200).json({ ok: true, observationId: actual, duplicateSuppressed: !actual, truthStatus: "OBSERVED", sourceReferencePersisted: false });
    } catch { res.status(503).json({ ok: false, error: "PARTNER_WRITE_AUDIT_TRANSACTION_FAILED" }); }
  });

  app.post("/api/partners/retail-closure/:closureId/connector-health", async (rawReq: Request, res: Response) => {
    const req = rawReq as PartnerRequest; const closureId = String(req.params.closureId ?? ""); const parsed = connectorHealthInput.safeParse(req.body);
    if (!z.string().uuid().safeParse(closureId).success || !parsed.success) {
      await auditedReject(req, res, "retail_closure:connector_health", z.string().uuid().safeParse(closureId).success ? closureId : null, "VALIDATION_FAILED", 400, "INVALID_CONNECTOR_HEALTH_RECEIPT"); return;
    }
    const auth = req.partnerAuth; if (!auth) { res.status(401).json({ ok: false, error: "PARTNER_API_KEY_REQUIRED" }); return; }
    const db = await dbOrFail(res); if (!db) return;
    if (!(await closureExists(auth.tenantId, closureId))) { await auditedReject(req, res, "retail_closure:connector_health", closureId, "REJECTED", 404, "CLOSURE_NOT_FOUND"); return; }
    const contract = await db.execute(sql`SELECT provider_key,state FROM retail_connector_contracts WHERE tenant_id=${auth.tenantId} AND contract_id=${parsed.data.contractId}::uuid AND disabled_at IS NULL LIMIT 1`);
    const row = contract.rows[0] as { provider_key?: unknown; state?: unknown } | undefined;
    if (!row?.provider_key || row.state !== "APPROVED_READ_ONLY") { await auditedReject(req, res, "retail_closure:connector_health", closureId, "REJECTED", 412, "CONNECTOR_NOT_APPROVED_READ_ONLY"); return; }
    const providerKey = String(row.provider_key); const requiredScope = `retail_closure:connector_health:${providerKey}`;
    if (!(await requireScope(req, res, requiredScope, closureId))) return;
    if (new Date(parsed.data.observedAt).getTime() > Date.now() + 300_000) { await auditedReject(req, res, requiredScope, closureId, "VALIDATION_FAILED", 400, "CONNECTOR_HEALTH_TIME_IN_FUTURE"); return; }
    try {
      const actual = await db.transaction(async (tx: any) => {
        const receiptId = randomUUID();
        const inserted = await tx.execute(sql`
          INSERT INTO retail_closure_connector_receipts
            (receipt_id,tenant_id,closure_id,contract_id,provider_key,health_status,capability_scopes,evidence_hash,observed_at,recorded_by,actor_api_key_id)
          VALUES (${receiptId},${auth.tenantId},${closureId}::uuid,${parsed.data.contractId}::uuid,${providerKey},${parsed.data.healthStatus},${JSON.stringify(Array.from(new Set(parsed.data.capabilityScopes)))}::jsonb,${parsed.data.evidenceHash.toLowerCase()},${parsed.data.observedAt}::timestamptz,${auth.sponsorUserId},${auth.apiKeyId})
          ON CONFLICT (tenant_id,closure_id,contract_id,evidence_hash) DO NOTHING RETURNING receipt_id
        `);
        const id = (inserted.rows[0] as { receipt_id?: string } | undefined)?.receipt_id ?? null;
        await insertUsage(tx, req, requiredScope, closureId, "ACCEPTED"); return id;
      });
      res.status(actual ? 201 : 200).json({ ok: true, receiptId: actual, providerKey, healthStatus: parsed.data.healthStatus, duplicateSuppressed: !actual, providerSecretStored: false });
    } catch { res.status(503).json({ ok: false, error: "PARTNER_WRITE_AUDIT_TRANSACTION_FAILED" }); }
  });
}