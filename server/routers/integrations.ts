import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { sql, type SQL } from "drizzle-orm";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "../_core/tenant";
import { getIntegrationCatalogEntry, INTEGRATION_CATALOG } from "../../shared/integration-catalog";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { getOperationalReadiness, projectOperationalReadiness } from "../integrations/operationalReadiness";

type IntegrationRow = {
  id: number;
  tenant_id: string;
  name: string;
  integration_type: string;
  status: string;
  last_checked_at: Date | string | null;
  last_check_result: string | null;
  is_enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
};
type ApiKeyListRow = {
  id: number;
  name: string;
  key_prefix: string;
  key_hint: string | null;
  scopes: string[];
  rate_limit: number;
  last_used_at: Date | string | null;
  expires_at: Date | string | null;
  is_active: boolean;
  created_at: Date | string;
};

async function q<T = Record<string, unknown>>(statement: SQL): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const result = await db.execute(statement);
  return result.rows as T[];
}
async function exec(statement: SQL): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.execute(statement);
}
async function audit(tenantId: string, actorId: string, action: string, entityId: string, value?: unknown) {
  await exec(sql`INSERT INTO audit_trail
    (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (${tenantId}, ${actorId}, ${action}, 'integration', ${entityId}, ${value ? JSON.stringify(value) : null}::jsonb)`);
}

// A tenant manager may cancel a requested service, but can never label a provider
// ACTIVE manually.  ACTIVE must be produced by the server-held verification path.
const ownerRequestedConnectionStatus = z.enum(["DISABLED", "NOT_CONFIGURED"]);

function requireIntegrationManager(user: { id: number; role: string }) {
  const isTenantAdmin = user.role === "admin";
  const isPlatformOwner = isPlatformOwnerIdentity({ id: user.id, role: user.role });
  if (!isTenantAdmin && !isPlatformOwner) {
    throw new TRPCError({ code: "FORBIDDEN", message: "يتطلب إجراء التكامل مدير المؤسسة" });
  }
}

const integrationsProcedure = admittedEnterpriseProcedure("integrations", "integrations");

export const integrationsRouter = router({
  /** Non-secret integration catalogue and this tenant's persisted connection state. */
  connectionCenter: integrationsProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    // Never return config: even an encrypted or future server-only setting must
    // not become a hidden client-side secret by way of the connection center.
    const rows = await q<IntegrationRow>(sql`SELECT id,tenant_id,name,integration_type,status,last_checked_at,last_check_result,is_enabled,created_at,updated_at FROM integration_registry WHERE tenant_id = ${tenantId} ORDER BY name`);
    return {
      catalog: INTEGRATION_CATALOG,
      connections: rows,
      operationalReadiness: [
        projectOperationalReadiness(getOperationalReadiness("gps")),
        projectOperationalReadiness(getOperationalReadiness("insurance")),
      ],
    };
  }),

  /**
   * Starts a tracked provider hand-off for this tenant. It never accepts a secret
   * or marks a provider ACTIVE: the return journey must pass a real health check.
   */
  beginConnection: integrationsProcedure.input(z.object({ integrationId: z.string().trim().min(2).max(64) })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    const entry = getIntegrationCatalogEntry(input.integrationId);
    if (!entry) throw new Error("نوع التكامل غير معروف");
    const tenantId = resolveTenantId(ctx.user);
    const requestConfig = JSON.stringify({
      connectionMode: entry.connectionMode,
      providerUrl: entry.startUrl,
      requestedAt: new Date().toISOString(),
      requestedBy: ctx.user.id,
    });
    const existing = await q<{ id: number }>(sql`SELECT id FROM integration_registry
      WHERE tenant_id = ${tenantId} AND integration_type = ${entry.id} ORDER BY id DESC LIMIT 1`);
    if (existing[0]?.id) {
      await exec(sql`UPDATE integration_registry SET status = 'AWAITING_AUTHORIZATION', is_enabled = false,
        config = ${requestConfig}::jsonb, last_checked_at = NOW(), last_check_result = 'AWAITING_AUTH', updated_at = NOW()
        WHERE id = ${existing[0].id} AND tenant_id = ${tenantId}`);
    } else {
      await exec(sql`INSERT INTO integration_registry
        (tenant_id, name, integration_type, status, config, last_checked_at, last_check_result, is_enabled)
        VALUES (${tenantId}, ${entry.nameAr}, ${entry.id}, 'AWAITING_AUTHORIZATION', ${requestConfig}::jsonb, NOW(), 'AWAITING_AUTH', false)`);
    }
    await audit(tenantId, ctx.user.openId, "INTEGRATION_CONNECTION_REQUESTED", entry.id, { mode: entry.connectionMode });
    return {
      started: true as const,
      integrationId: entry.id,
      connectionMode: entry.connectionMode,
      startUrl: entry.startUrl,
      prerequisiteAr: entry.prerequisiteAr,
      state: "AWAITING_AUTHORIZATION" as const,
    };
  }),

  list: integrationsProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    return q<IntegrationRow>(sql`SELECT id,tenant_id,name,integration_type,status,last_checked_at,last_check_result,is_enabled,created_at,updated_at FROM integration_registry WHERE tenant_id = ${tenantId} ORDER BY name`);
  }),

  updateStatus: integrationsProcedure.input(z.object({ id: z.number().int().positive(), status: ownerRequestedConnectionStatus })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    const tenantId = resolveTenantId(ctx.user);
    const status = input.status;
    const updated = await q<{ id: number }>(sql`UPDATE integration_registry SET status = ${status}, last_checked_at = NOW(),
      last_check_result = ${status}, updated_at = NOW()
      WHERE id = ${input.id} AND tenant_id = ${tenantId}
      RETURNING id`);
    if (!updated[0]) {
      throw new TRPCError({ code: "NOT_FOUND", message: "التكامل غير موجود داخل المؤسسة الحالية" });
    }
    await audit(tenantId, ctx.user.openId, "INTEGRATION_STATUS_UPDATED", String(input.id), { status });
    return { success: true };
  }),

  listApiKeys: integrationsProcedure.query(async ({ ctx }) => {
    requireIntegrationManager(ctx.user);
    const tenantId = resolveTenantId(ctx.user);
    return q<ApiKeyListRow>(sql`SELECT id, name, key_prefix, key_hint, scopes, rate_limit,
      last_used_at, expires_at, is_active, created_at
      FROM api_keys WHERE tenant_id = ${tenantId} ORDER BY created_at DESC`);
  }),

  createApiKey: integrationsProcedure.input(z.object({
    name: z.string().min(2).max(128),
    scopes: z.array(z.string().min(1).max(128)).max(50).default([]),
    rateLimit: z.number().int().min(1).max(1000000).default(1000),
    expiresAt: z.string().datetime().optional(),
  })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    const tenantId = resolveTenantId(ctx.user);
    const rawKey = `hrb_${randomBytes(32).toString("base64url")}`;
    const prefix = rawKey.slice(0, 12);
    const hint = rawKey.slice(-4);
    const hash = createHash("sha256").update(rawKey, "utf8").digest("hex");
    const rows = await q<{ id: number }>(sql`INSERT INTO api_keys
      (tenant_id, name, key_hash, key_prefix, key_hint, scopes, rate_limit,
       expires_at, created_by, is_active)
      VALUES (${tenantId}, ${input.name}, ${hash}, ${prefix}, ${hint},
        ${JSON.stringify(input.scopes)}::jsonb, ${input.rateLimit},
        ${input.expiresAt ? new Date(input.expiresAt) : null}, ${ctx.user.openId}, true)
      RETURNING id`);
    const id = rows[0]?.id;
    if (!id) throw new Error("API key insert failed");
    await audit(tenantId, ctx.user.openId, "API_KEY_CREATED", String(id), { prefix, scopes: input.scopes });
    return { success: true, id, key: rawKey, prefix, hint };
  }),

  revokeApiKey: integrationsProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    requireIntegrationManager(ctx.user);
    const tenantId = resolveTenantId(ctx.user);
    const revoked = await q<{ id: number }>(sql`UPDATE api_keys SET is_active = false
      WHERE id = ${input.id} AND tenant_id = ${tenantId} AND is_active = true
      RETURNING id`);
    if (!revoked[0]) {
      throw new TRPCError({ code: "NOT_FOUND", message: "مفتاح API غير موجود داخل المؤسسة الحالية" });
    }
    await audit(tenantId, ctx.user.openId, "API_KEY_REVOKED", String(input.id));
    return { success: true };
  }),

  getStats: integrationsProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const integrations = await q<{ total: number; active: number; not_configured: number }>(sql`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
      COUNT(*) FILTER (WHERE status = 'NOT_CONFIGURED')::int AS not_configured
      FROM integration_registry WHERE tenant_id = ${tenantId}`);
    const keys = await q<{ total_keys: number; active_keys: number }>(sql`SELECT
      COUNT(*)::int AS total_keys,
      COUNT(*) FILTER (WHERE is_active = true)::int AS active_keys
      FROM api_keys WHERE tenant_id = ${tenantId}`);
    return { ...(integrations[0] ?? {}), ...(keys[0] ?? {}) };
  }),
});