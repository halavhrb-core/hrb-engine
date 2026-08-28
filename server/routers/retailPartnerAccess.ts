import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const partnerScopes = [
  "retail_closure:tasks:read",
  "retail_closure:observations:write",
  "retail_closure:connector_health:SHAMEL",
  "retail_closure:connector_health:GENERIC_POS",
  "retail_closure:connector_health:GENERIC_ERP",
  "retail_closure:connector_health:ONVIF_NVR",
  "retail_closure:connector_health:IOT_SENSOR",
  "retail_closure:connector_health:SIGNED_EXPORT",
  "retail_closure:connector_health:CUSTOM_READONLY",
] as const;

type PartnerScope = (typeof partnerScopes)[number];

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function newKey(): string {
  return `hrb_${randomBytes(24).toString("base64url")}`;
}

function requireOwner(ctx: { user: { id: number; role?: string; tenantRole?: string | null } | null | undefined }) {
  const tenantRole = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner", "business_owner"].includes(tenantRole || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_OPERATION_REQUIRED" });
  }
  return ctx.user;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

async function appendAudit(tx: any, tenantId: string, actorId: number, action: string, keyId: number, detail: Record<string, unknown>) {
  await tx.execute(sql`
    INSERT INTO audit_trail (tenant_id,actor_id,action,entity_type,entity_id,new_value)
    VALUES (${tenantId},${String(actorId)},${action},'retail_partner_key',${String(keyId)},${JSON.stringify(detail)}::jsonb)
  `);
}

export const retailPartnerAccessRouter = router({
  issueKey: admittedTenantProcedure
    .input(z.object({
      name: z.string().trim().min(2).max(128),
      environment: z.enum(["production", "staging", "development"]).default("production"),
      scopes: z.array(z.enum(partnerScopes)).min(1).max(partnerScopes.length),
      requestsPerMinute: z.number().int().min(1).max(1000).default(60),
      expiresInDays: z.number().int().min(1).max(365).default(90),
    }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireOwner(ctx); const db = await dbOrThrow();
      const scopes = Array.from(new Set(input.scopes)) as PartnerScope[];
      const rawKey = newKey();
      const expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString();
      const grantId = randomUUID();
      const keyId = await db.transaction(async (tx: any) => {
        const inserted = await tx.execute(sql`
          INSERT INTO api_keys
            (tenant_id,name,provider,environment,scopes,key_hash,key_prefix,key_hint,encrypted_key,rate_limit,is_active,expires_at,created_by,rotation_count)
          VALUES
            (${ctx.tenantId},${input.name},'hrb-partner',${input.environment},${JSON.stringify(scopes)}::jsonb,
             ${sha(rawKey)},${rawKey.slice(0,12)},${rawKey.slice(-4)},NULL,${input.requestsPerMinute},true,${expiresAt},${owner.id},0)
          RETURNING id
        `);
        const id = Number((inserted.rows[0] as { id?: unknown } | undefined)?.id);
        if (!Number.isInteger(id) || id <= 0) throw new Error("PARTNER_KEY_INSERT_FAILED");
        await tx.execute(sql`
          INSERT INTO retail_partner_key_grants
            (grant_id,tenant_id,api_key_id,allowed_scopes,requests_per_minute,status,expires_at,granted_by)
          VALUES
            (${grantId},${ctx.tenantId},${id},${JSON.stringify(scopes)}::jsonb,${input.requestsPerMinute},'ACTIVE',${expiresAt},${owner.id})
        `);
        await appendAudit(tx, ctx.tenantId, owner.id, "RETAIL_PARTNER_KEY_ISSUED", id, {
          grantId, name: input.name, environment: input.environment, scopes, requestsPerMinute: input.requestsPerMinute, expiresAt,
        });
        return id;
      });
      return {
        keyId: String(keyId), grantId, name: input.name, rawKey, keyHint: rawKey.slice(-4), scopes,
        requestsPerMinute: input.requestsPerMinute, expiresAt,
        warning: "احفظ المفتاح الآن — لن يُعرض مرة أخرى.",
      };
    }),

  listKeys: admittedTenantProcedure.query(async ({ ctx }) => {
    requireOwner(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT k.id,k.name,k.environment,k.key_hint,k.is_active,k.rotation_count,k.last_used_at,k.created_at,
             g.grant_id,g.allowed_scopes,g.requests_per_minute,g.status,g.valid_from,g.expires_at,g.revoked_at
      FROM api_keys k
      JOIN retail_partner_key_grants g ON g.tenant_id=k.tenant_id AND g.api_key_id=k.id
      WHERE k.tenant_id=${ctx.tenantId} AND k.provider='hrb-partner'
      ORDER BY k.created_at DESC
    `)).rows;
  }),

  rotateKey: admittedTenantProcedure
    .input(z.object({ keyId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireOwner(ctx); const db = await dbOrThrow(); const rawKey = newKey();
      const updated = await db.transaction(async (tx: any) => {
        const result = await tx.execute(sql`
          UPDATE api_keys k
          SET key_hash=${sha(rawKey)},key_prefix=${rawKey.slice(0,12)},key_hint=${rawKey.slice(-4)},rotation_count=rotation_count+1,is_active=true
          FROM retail_partner_key_grants g
          WHERE k.tenant_id=${ctx.tenantId} AND k.id=${input.keyId} AND k.provider='hrb-partner'
            AND g.tenant_id=k.tenant_id AND g.api_key_id=k.id AND g.status='ACTIVE' AND g.expires_at>now()
          RETURNING k.id,k.rotation_count
        `);
        const row = result.rows[0] as { id?: unknown; rotation_count?: unknown } | undefined;
        if (!row?.id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PARTNER_KEY_NOT_ACTIVE" });
        await appendAudit(tx, ctx.tenantId, owner.id, "RETAIL_PARTNER_KEY_ROTATED", input.keyId, { rotationCount: Number(row.rotation_count) });
        return Number(row.rotation_count);
      });
      return { keyId: String(input.keyId), rawKey, keyHint: rawKey.slice(-4), rotationCount: updated, warning: "احفظ المفتاح الجديد الآن — لن يُعرض مرة أخرى." };
    }),

  revokeKey: admittedTenantProcedure
    .input(z.object({ keyId: z.number().int().positive(), reason: z.string().trim().min(3).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireOwner(ctx); const db = await dbOrThrow();
      await db.transaction(async (tx: any) => {
        const result = await tx.execute(sql`
          UPDATE retail_partner_key_grants
          SET status='REVOKED',revoked_by=${owner.id},revoked_at=now(),updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND api_key_id=${input.keyId} AND status='ACTIVE'
          RETURNING api_key_id
        `);
        if (!result.rows[0]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PARTNER_KEY_NOT_ACTIVE" });
        await tx.execute(sql`UPDATE api_keys SET is_active=false WHERE tenant_id=${ctx.tenantId} AND id=${input.keyId} AND provider='hrb-partner'`);
        await appendAudit(tx, ctx.tenantId, owner.id, "RETAIL_PARTNER_KEY_REVOKED", input.keyId, { reason: input.reason });
      });
      return { keyId: String(input.keyId), status: "REVOKED" as const };
    }),
});