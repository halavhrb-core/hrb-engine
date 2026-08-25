import { randomBytes, createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const readDomains = ["INVENTORY", "ACCOUNTING", "ADMINISTRATION"] as const;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const shortCode = () => randomBytes(6).toString("base64url").toUpperCase().slice(0, 10);

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
function requireTenantAdmin(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
  return ctx.user;
}
async function event(db: any, tenantId: string, handoffId: string, connectionId: string, action: string, actorId: number | null, detail: Record<string, unknown>) {
  await db.execute(sql`INSERT INTO owner_source_handoff_events (tenant_id,handoff_id,connection_id,action,actor_id,detail) VALUES (${tenantId},${handoffId},${connectionId},${action},${actorId},${JSON.stringify(detail)}::jsonb)`);
  if (actorId !== null) await db.execute(sql`INSERT INTO business_onboarding_audit_log (tenant_id,action,actor_id,correlation_id,subject_type,subject_ref,detail) VALUES (${tenantId},${`OWNER_SMART_READ_${action}`},${actorId},${randomUUID()},'OWNER_SOURCE_HANDOFF',${handoffId},${JSON.stringify(detail)}::jsonb)`);
}

export const ownerSmartReadRouter = router({
  issue: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ connectionId: z.string().uuid(), domains: z.array(z.enum(readDomains)).min(1).max(3), expiresInMinutes: z.number().int().min(5).max(60).default(15) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx); const db = await dbOrThrow();
      const source = await db.execute(sql`SELECT connection_id, source_label, access_mode, write_back_enabled, disabled_at FROM source_mirror_connections WHERE tenant_id=${ctx.tenantId} AND connection_id=${input.connectionId} LIMIT 1`);
      const connection = source.rows[0] as { connection_id?: string; source_label?: string; access_mode?: string; write_back_enabled?: boolean; disabled_at?: Date | null } | undefined;
      if (!connection || connection.disabled_at) throw new TRPCError({ code: "NOT_FOUND", message: "SOURCE_MIRROR_NOT_FOUND" });
      if (connection.access_mode !== "READ_ONLY" || connection.write_back_enabled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SOURCE_MIRROR_NOT_READ_ONLY" });
      const handoffId = randomUUID(); const token = randomBytes(32).toString("base64url"); const code = shortCode();
      await db.execute(sql`INSERT INTO owner_source_handoffs (handoff_id,tenant_id,connection_id,short_code,token_hash,requested_domains,expires_at,issued_by) VALUES (${handoffId},${ctx.tenantId},${input.connectionId},${code},${tokenHash(token)},${JSON.stringify(Array.from(new Set(input.domains)))}::jsonb,now() + (${input.expiresInMinutes} * interval '1 minute'),${actor.id})`);
      await event(db, ctx.tenantId, handoffId, input.connectionId, "ISSUED", actor.id, { domains: Array.from(new Set(input.domains)), expiresInMinutes: input.expiresInMinutes });
      return { handoffId, shortCode: code, oneTimeToken: token, expiresInMinutes: input.expiresInMinutes, readOnly: true as const, writeBackEnabled: false as const };
    }),

  list: admittedEnterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    requireTenantAdmin(ctx); const db = await dbOrThrow();
    const result = await db.execute(sql`SELECT h.handoff_id,h.connection_id,h.short_code,h.requested_domains,h.status,h.expires_at,h.consumed_at,h.revoked_at,h.created_at,c.source_label,c.source_method FROM owner_source_handoffs h JOIN source_mirror_connections c ON c.tenant_id=h.tenant_id AND c.connection_id=h.connection_id WHERE h.tenant_id=${ctx.tenantId} ORDER BY h.created_at DESC`);
    return result.rows;
  }),

  revoke: admittedEnterpriseProcedure("integrations", "integrations").input(z.object({ handoffId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    const actor = requireTenantAdmin(ctx); const db = await dbOrThrow();
    const found = await db.execute(sql`SELECT handoff_id,connection_id,status FROM owner_source_handoffs WHERE tenant_id=${ctx.tenantId} AND handoff_id=${input.handoffId} FOR UPDATE`);
    const row = found.rows[0] as { handoff_id?: string; connection_id?: string; status?: string } | undefined;
    if (!row?.handoff_id || !row.connection_id) throw new TRPCError({ code: "NOT_FOUND", message: "OWNER_SOURCE_HANDOFF_NOT_FOUND" });
    if (row.status === "REVOKED") return { handoffId: input.handoffId, status: "REVOKED" as const, idempotent: true as const };
    await db.execute(sql`UPDATE owner_source_handoffs SET status='REVOKED',revoked_at=now(),revoked_by=${actor.id},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND handoff_id=${input.handoffId}`);
    await event(db, ctx.tenantId, input.handoffId, row.connection_id, "REVOKED", actor.id, {});
    return { handoffId: input.handoffId, status: "REVOKED" as const, idempotent: false as const };
  }),

  consume: publicProcedure.input(z.object({ token: z.string().min(32).max(256) })).mutation(async ({ input }) => {
    const db = await dbOrThrow();
    return db.transaction(async (tx: any) => {
      const found = await tx.execute(sql`SELECT h.handoff_id,h.tenant_id,h.connection_id,h.status,h.expires_at,h.requested_domains,c.source_method,c.access_mode,c.write_back_enabled,c.disabled_at FROM owner_source_handoffs h JOIN source_mirror_connections c ON c.tenant_id=h.tenant_id AND c.connection_id=h.connection_id WHERE h.token_hash=${tokenHash(input.token)} FOR UPDATE`);
      const handoff = found.rows[0] as { handoff_id?: string; tenant_id?: string; connection_id?: string; status?: string; expires_at?: Date; requested_domains?: unknown; source_method?: string; access_mode?: string; write_back_enabled?: boolean; disabled_at?: Date | null } | undefined;
      if (!handoff?.handoff_id || !handoff.tenant_id || !handoff.connection_id) throw new TRPCError({ code: "NOT_FOUND", message: "OWNER_SOURCE_HANDOFF_NOT_FOUND" });
      if (handoff.status !== "ACTIVE" || handoff.disabled_at || handoff.access_mode !== "READ_ONLY" || handoff.write_back_enabled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "OWNER_SOURCE_HANDOFF_NOT_ACTIVE" });
      if (!handoff.expires_at || handoff.expires_at.getTime() <= Date.now()) {
        await tx.execute(sql`UPDATE owner_source_handoffs SET status='EXPIRED',updated_at=now() WHERE tenant_id=${handoff.tenant_id} AND handoff_id=${handoff.handoff_id} AND status='ACTIVE'`);
        await event(tx, handoff.tenant_id, handoff.handoff_id, handoff.connection_id, "EXPIRED", null, {});
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "OWNER_SOURCE_HANDOFF_EXPIRED" });
      }
      await tx.execute(sql`UPDATE owner_source_handoffs SET status='CONSUMED',consumed_at=now(),updated_at=now() WHERE tenant_id=${handoff.tenant_id} AND handoff_id=${handoff.handoff_id} AND status='ACTIVE'`);
      await event(tx, handoff.tenant_id, handoff.handoff_id, handoff.connection_id, "CONNECTOR_NOT_CONFIGURED", null, { sourceMethod: handoff.source_method, requestedDomains: handoff.requested_domains });
      return { handoffId: handoff.handoff_id, connectionId: handoff.connection_id, sourceMethod: handoff.source_method, requestedDomains: handoff.requested_domains, state: "CONNECTOR_NOT_CONFIGURED" as const, readOnly: true as const, writeBackEnabled: false as const };
    });
  }),
});
