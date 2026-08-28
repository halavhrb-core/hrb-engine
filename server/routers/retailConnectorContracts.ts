import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";

const providers = ["SHAMEL", "GENERIC_POS", "GENERIC_ERP", "ONVIF_NVR", "IOT_SENSOR", "SIGNED_EXPORT", "CUSTOM_READONLY"] as const;
const modes = ["READ_ONLY_API", "SIGNED_EXPORT", "LOCAL_AGENT", "WEBHOOK"] as const;
const profileKinds: Record<(typeof providers)[number], readonly string[]> = {
  SHAMEL: ["ERP"], GENERIC_POS: ["POS"], GENERIC_ERP: ["ERP"], ONVIF_NVR: ["CAMERA"], IOT_SENSOR: ["SENSOR"], SIGNED_EXPORT: ["ERP", "POS", "LOCAL_AGENT", "SIGNED_BATCH"], CUSTOM_READONLY: ["ERP", "POS", "CAMERA", "SENSOR", "LOCAL_AGENT", "SIGNED_BATCH"],
};

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
function requireTenantOwner(ctx: { user: { id: number; role?: string; tenantRole?: string | null } | null | undefined }) {
  const tenantRole = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner", "business_owner"].includes(tenantRole || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_CONNECTOR_OPERATION_REQUIRED" });
  }
  return ctx.user;
}
async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, contractId: string, detail: Record<string, unknown>) {
  await recordAuditEvent({ userId: ctx.user.id, tenantId: ctx.tenantId, action, entityType: "retail_connector_contract", entityId: contractId, metadata: detail, auditStatus: "success" });
}

export const retailConnectorContractsRouter = router({
  create: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ profileId: z.string().uuid(), providerKey: z.enum(providers), providerLabel: z.string().trim().min(2).max(160), adapterMode: z.enum(modes) }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      const profileResult = await db.execute(sql`SELECT profile_id,source_kind,state FROM operational_source_profiles WHERE tenant_id=${ctx.tenantId} AND profile_id=${input.profileId} AND disabled_at IS NULL LIMIT 1`);
      const profile = profileResult.rows[0] as { profile_id?: string; source_kind?: string; state?: string } | undefined;
      if (!profile?.profile_id || !profile.source_kind) throw new TRPCError({ code: "NOT_FOUND", message: "OPERATIONAL_SOURCE_PROFILE_NOT_FOUND" });
      if (!profileKinds[input.providerKey].includes(profile.source_kind)) throw new TRPCError({ code: "BAD_REQUEST", message: "PROVIDER_PROFILE_KIND_MISMATCH" });
      if (profile.state !== "PENDING_APPROVAL") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PROFILE_NOT_PENDING_OWNER_APPROVAL" });
      const contractId = randomUUID();
      try {
        await db.execute(sql`
          INSERT INTO retail_connector_contracts (contract_id,tenant_id,profile_id,provider_key,provider_label,adapter_mode,created_by)
          VALUES (${contractId},${ctx.tenantId},${input.profileId},${input.providerKey},${input.providerLabel},${input.adapterMode},${owner.id})
        `);
      } catch { throw new TRPCError({ code: "CONFLICT", message: "CONNECTOR_CONTRACT_ALREADY_EXISTS" }); }
      await audit(ctx, "retail_connector_contract_created", contractId, { providerKey: input.providerKey, providerLabel: input.providerLabel, adapterMode: input.adapterMode, state: "PENDING_VENDOR_EVIDENCE", providerConnected: false });
      return { contractId, state: "PENDING_VENDOR_EVIDENCE" as const, providerConnected: false as const, writeBackEnabled: false as const };
    }),

  recordSyntheticVerification: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ contractId: z.string().uuid(), documentationHash: z.string().regex(/^[a-f0-9]{64}$/i), adapterEvidenceHash: z.string().regex(/^[a-f0-9]{64}$/i), approvedAdapterRef: z.string().trim().regex(/^[a-z0-9][a-z0-9_.:-]{2,127}$/i) }))
    .mutation(async ({ ctx, input }) => {
      requireTenantOwner(ctx); const db = await dbOrThrow();
      const changed = await db.execute(sql`
        UPDATE retail_connector_contracts SET documentation_hash=${input.documentationHash.toLowerCase()},approved_adapter_ref=${input.approvedAdapterRef},synthetic_tested_at=now(),state='SYNTHETIC_TEST_READY',updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND contract_id=${input.contractId} AND state='PENDING_VENDOR_EVIDENCE'
        RETURNING contract_id
      `);
      if (!(changed.rows[0] as { contract_id?: string } | undefined)?.contract_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CONNECTOR_CONTRACT_NOT_PENDING_EVIDENCE" });
      await audit(ctx, "retail_connector_synthetic_verification_recorded", input.contractId, { adapterEvidenceHash: input.adapterEvidenceHash.toLowerCase(), approvedAdapterRef: input.approvedAdapterRef, providerConnected: false });
      return { contractId: input.contractId, state: "SYNTHETIC_TEST_READY" as const, providerConnected: false as const };
    }),

  approveReadOnly: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ contractId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      const contract = await db.transaction(async (tx: any) => {
        const changed = await tx.execute(sql`
          UPDATE retail_connector_contracts SET state='APPROVED_READ_ONLY',approved_by=${owner.id},approved_at=now(),updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND contract_id=${input.contractId} AND state='SYNTHETIC_TEST_READY'
          RETURNING profile_id,provider_key,adapter_mode
        `);
        const row = changed.rows[0] as { profile_id?: string; provider_key?: string; adapter_mode?: string } | undefined;
        if (!row?.profile_id) return undefined;
        await tx.execute(sql`UPDATE operational_source_profiles SET state='ACTIVE',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND profile_id=${row.profile_id} AND state='PENDING_APPROVAL'`);
        return row;
      });
      if (!contract?.profile_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CONNECTOR_CONTRACT_NOT_SYNTHETIC_READY" });
      await audit(ctx, "retail_connector_read_only_approved", input.contractId, { providerKey: contract.provider_key, adapterMode: contract.adapter_mode, profileId: contract.profile_id, providerConnected: false, writeBackEnabled: false });
      return { contractId: input.contractId, state: "APPROVED_READ_ONLY" as const, profileState: "ACTIVE" as const, providerConnected: false as const, writeBackEnabled: false as const };
    }),

  list: admittedEnterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    requireTenantOwner(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT c.contract_id,c.profile_id,c.provider_key,c.provider_label,c.adapter_mode,c.state,c.approved_adapter_ref,c.synthetic_tested_at,c.approved_at,c.disabled_at,p.display_name,p.source_kind
      FROM retail_connector_contracts c JOIN operational_source_profiles p ON p.tenant_id=c.tenant_id AND p.profile_id=c.profile_id
      WHERE c.tenant_id=${ctx.tenantId} ORDER BY c.created_at DESC
    `)).rows;
  }),

  revoke: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ contractId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const owner = requireTenantOwner(ctx); const db = await dbOrThrow();
      const contract = await db.transaction(async (tx: any) => {
        const changed = await tx.execute(sql`
          UPDATE retail_connector_contracts SET state='REVOKED',disabled_at=now(),updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND contract_id=${input.contractId} AND state NOT IN ('REVOKED','DISABLED')
          RETURNING profile_id,provider_key
        `);
        const row = changed.rows[0] as { profile_id?: string; provider_key?: string } | undefined;
        if (!row?.profile_id) return undefined;
        await tx.execute(sql`UPDATE operational_source_profiles SET state='REVOKED',disabled_at=now(),updated_at=now() WHERE tenant_id=${ctx.tenantId} AND profile_id=${row.profile_id}`);
        return row;
      });
      if (!contract?.profile_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CONNECTOR_CONTRACT_NOT_REVOCABLE" });
      await audit(ctx, "retail_connector_revoked", input.contractId, { providerKey: contract.provider_key, reason: input.reason, providerConnected: false });
      return { contractId: input.contractId, state: "REVOKED" as const, profileState: "REVOKED" as const };
    }),
});
