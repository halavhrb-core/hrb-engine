import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const sourceKinds = ["POS", "CAMERA", "SENSOR", "ERP", "LOCAL_AGENT", "SIGNED_BATCH"] as const;
const eventKinds = ["POS_RECEIPT", "VEHICLE_CLASS_OBSERVED", "VEHICLE_TOKEN_OBSERVED", "SENSOR_READING", "DELIVERY_ARRIVAL", "INVOICE_PRESENTED"] as const;
const domains = ["INVENTORY", "ACCOUNTING", "ADMINISTRATION"] as const;
const blockedKey = /(?:image|video|audio|base64|plate|face|biometric|credential|password|secret|api.?key|token|webhook)/i;
const blockedValue = /(?:^data:|base64|\.(?:png|jpe?g|webp|mp4|mov|avi|mp3|wav)(?:\?|$))/i;

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
function requireBusinessAdmin(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
  return ctx.user;
}
function rejectSensitiveValue(value: unknown, depth = 0): void {
  if (depth > 5) throw new TRPCError({ code: "BAD_REQUEST", message: "EVENT_PAYLOAD_TOO_DEEP" });
  if (typeof value === "string") {
    if (value.length > 500 || blockedValue.test(value)) throw new TRPCError({ code: "BAD_REQUEST", message: "SENSITIVE_MEDIA_OR_IDENTIFIER_FORBIDDEN" });
    return;
  }
  if (Array.isArray(value)) { value.forEach((entry) => rejectSensitiveValue(entry, depth + 1)); return; }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (blockedKey.test(key)) throw new TRPCError({ code: "BAD_REQUEST", message: "SENSITIVE_EVENT_FIELD_FORBIDDEN" });
      rejectSensitiveValue(entry, depth + 1);
    }
  }
}
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
const hash = (value: unknown) => createHash("sha256").update(canonicalJson(value)).digest("hex");
async function audit(db: any, tenantId: string, action: string, actorId: number | null, detail: Record<string, unknown>, profileId?: string, eventId?: string, correlationId?: string) {
  await db.execute(sql`INSERT INTO operational_event_audit_log (tenant_id,profile_id,event_id,correlation_id,action,actor_id,detail) VALUES (${tenantId},${profileId ?? null},${eventId ?? null},${correlationId ?? null},${action},${actorId},${JSON.stringify(detail)}::jsonb)`);
}

const metadataPayload = z.record(z.string(), z.unknown()).default({});

export const operationalEventsRouter = router({
  createProfile: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ connectionId: z.string().uuid(), sourceKind: z.enum(sourceKinds), displayName: z.string().trim().min(2).max(160), domains: z.array(z.enum(domains)).min(1).max(3), retentionDays: z.number().int().min(1).max(90).default(30) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireBusinessAdmin(ctx); const db = await dbOrThrow();
      const source = await db.execute(sql`SELECT connection_id,access_mode,write_back_enabled,disabled_at FROM source_mirror_connections WHERE tenant_id=${ctx.tenantId} AND connection_id=${input.connectionId} LIMIT 1`);
      const row = source.rows[0] as { connection_id?: string; access_mode?: string; write_back_enabled?: boolean; disabled_at?: Date | null } | undefined;
      if (!row || row.disabled_at) throw new TRPCError({ code: "NOT_FOUND", message: "SOURCE_MIRROR_NOT_FOUND" });
      if (row.access_mode !== "READ_ONLY" || row.write_back_enabled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SOURCE_MIRROR_NOT_READ_ONLY" });
      const profileId = randomUUID();
      await db.execute(sql`INSERT INTO operational_source_profiles (profile_id,tenant_id,connection_id,source_kind,display_name,state,permitted_domains,retention_days,created_by) VALUES (${profileId},${ctx.tenantId},${input.connectionId},${input.sourceKind},${input.displayName},'PENDING_APPROVAL',${JSON.stringify(Array.from(new Set(input.domains)))}::jsonb,${input.retentionDays},${actor.id})`);
      await audit(db, ctx.tenantId, "SOURCE_PROFILE_CREATED_PENDING_APPROVAL", actor.id, { sourceKind: input.sourceKind, domains: input.domains, retentionDays: input.retentionDays }, profileId);
      return { profileId, state: "PENDING_APPROVAL" as const, readOnly: true as const, writeBackEnabled: false as const };
    }),

  activateProfile: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ profileId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireBusinessAdmin(ctx); const db = await dbOrThrow();
      const changed = await db.execute(sql`UPDATE operational_source_profiles SET state='ACTIVE',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND profile_id=${input.profileId} AND state='PENDING_APPROVAL' AND disabled_at IS NULL RETURNING profile_id`);
      if (!(changed.rows[0] as { profile_id?: string } | undefined)?.profile_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SOURCE_PROFILE_NOT_PENDING" });
      await audit(db, ctx.tenantId, "SOURCE_PROFILE_ACTIVATED", actor.id, {}, input.profileId);
      return { profileId: input.profileId, state: "ACTIVE" as const };
    }),

  listProfiles: admittedEnterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    requireBusinessAdmin(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`SELECT profile_id,connection_id,source_kind,display_name,state,permitted_domains,retention_days,disabled_at,created_at,updated_at FROM operational_source_profiles WHERE tenant_id=${ctx.tenantId} ORDER BY created_at DESC`)).rows;
  }),

  stageSyntheticEvent: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ profileId: z.string().uuid(), externalEventId: z.string().trim().min(3).max(190), eventKind: z.enum(eventKinds), occurredAt: z.string().datetime(), branchRef: z.string().trim().min(2).max(96), vehicleToken: z.string().trim().min(3).max(96).optional(), payload: metadataPayload }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireBusinessAdmin(ctx); const db = await dbOrThrow(); rejectSensitiveValue(input.payload);
      const profile = await db.execute(sql`SELECT profile_id,state FROM operational_source_profiles WHERE tenant_id=${ctx.tenantId} AND profile_id=${input.profileId} LIMIT 1`);
      if (!(profile.rows[0] as { profile_id?: string; state?: string } | undefined)?.profile_id) throw new TRPCError({ code: "NOT_FOUND", message: "OPERATIONAL_SOURCE_PROFILE_NOT_FOUND" });
      if ((profile.rows[0] as { state?: string }).state !== "ACTIVE") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "OPERATIONAL_SOURCE_PROFILE_NOT_ACTIVE" });
      const eventId = randomUUID(); const evidenceHash = hash({ eventKind: input.eventKind, occurredAt: input.occurredAt, branchRef: input.branchRef, vehicleToken: input.vehicleToken ?? null, payload: input.payload });
      const inserted = await db.execute(sql`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,vehicle_token,evidence_hash,payload,created_by) VALUES (${eventId},${ctx.tenantId},${input.profileId},${input.externalEventId},${input.eventKind},${input.occurredAt}::timestamptz,${input.branchRef},${input.vehicleToken ?? null},${evidenceHash},${JSON.stringify(input.payload)}::jsonb,${actor.id}) ON CONFLICT (tenant_id,profile_id,external_event_id) DO NOTHING RETURNING event_id`);
      const eventRow = inserted.rows[0] as { event_id?: string } | undefined;
      if (!eventRow?.event_id) return { state: "DUPLICATE_IGNORED" as const, evidenceHash };
      await audit(db, ctx.tenantId, "SYNTHETIC_EVENT_STAGED", actor.id, { eventKind: input.eventKind, branchRef: input.branchRef, metadataOnly: true }, input.profileId, eventId);
      return { state: "STAGED" as const, eventId, evidenceHash, automaticInvoiceCreation: false as const, writeBackEnabled: false as const };
    }),

  proposeCorrelation: admittedEnterpriseProcedure("accounting", "accounting")
    .input(z.object({ eventId: z.string().uuid(), documentType: z.enum(["INVOICE", "POS_RECEIPT", "DELIVERY_NOTE"]), documentRef: z.string().trim().min(2).max(128), occurredDeltaSeconds: z.number().int().min(0).max(900), reasonCode: z.enum(["SAME_BRANCH_TIME_WINDOW", "VEHICLE_TOKEN_TIME_WINDOW", "POS_REFERENCE_TIME_WINDOW"]) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireBusinessAdmin(ctx); const db = await dbOrThrow();
      const found = await db.execute(sql`SELECT event_id,profile_id FROM operational_observed_events WHERE tenant_id=${ctx.tenantId} AND event_id=${input.eventId} AND revoked_at IS NULL LIMIT 1`);
      const eventRow = found.rows[0] as { event_id?: string; profile_id?: string } | undefined;
      if (!eventRow?.event_id || !eventRow.profile_id) throw new TRPCError({ code: "NOT_FOUND", message: "OPERATIONAL_EVENT_NOT_FOUND" });
      const correlationId = randomUUID();
      const inserted = await db.execute(sql`INSERT INTO operational_event_correlations (correlation_id,tenant_id,event_id,document_type,document_ref,correlation_state,reason_code,occurred_delta_seconds) VALUES (${correlationId},${ctx.tenantId},${input.eventId},${input.documentType},${input.documentRef},'REVIEW_REQUIRED',${input.reasonCode},${input.occurredDeltaSeconds}) ON CONFLICT (tenant_id,event_id,document_type,document_ref) DO NOTHING RETURNING correlation_id`);
      const row = inserted.rows[0] as { correlation_id?: string } | undefined;
      if (!row?.correlation_id) return { state: "DUPLICATE_IGNORED" as const, automaticInvoiceCreation: false as const, automaticPayment: false as const };
      await audit(db, ctx.tenantId, "CORRELATION_PROPOSED_REVIEW_REQUIRED", actor.id, { documentType: input.documentType, reasonCode: input.reasonCode, automaticInvoiceCreation: false, automaticPayment: false }, eventRow.profile_id, input.eventId, correlationId);
      return { correlationId, state: "REVIEW_REQUIRED" as const, automaticInvoiceCreation: false as const, automaticPayment: false as const };
    }),

  listCorrelations: admittedEnterpriseProcedure("accounting", "accounting").query(async ({ ctx }) => {
    requireBusinessAdmin(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`SELECT correlation_id,event_id,document_type,document_ref,correlation_state,reason_code,occurred_delta_seconds,reviewed_by,reviewed_at,created_at FROM operational_event_correlations WHERE tenant_id=${ctx.tenantId} ORDER BY created_at DESC`)).rows;
  }),

  reviewCorrelation: admittedEnterpriseProcedure("accounting", "accounting")
    .input(z.object({ correlationId: z.string().uuid(), decision: z.enum(["CONFIRMED", "REJECTED"]) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireBusinessAdmin(ctx); const db = await dbOrThrow();
      const changed = await db.execute(sql`UPDATE operational_event_correlations SET correlation_state=${input.decision},reviewed_by=${actor.id},reviewed_at=now(),updated_at=now() WHERE tenant_id=${ctx.tenantId} AND correlation_id=${input.correlationId} AND correlation_state='REVIEW_REQUIRED' RETURNING event_id`);
      const row = changed.rows[0] as { event_id?: string } | undefined;
      if (!row?.event_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CORRELATION_NOT_REVIEWABLE" });
      await audit(db, ctx.tenantId, `CORRELATION_${input.decision}`, actor.id, { automaticInvoiceCreation: false, automaticPayment: false }, undefined, row.event_id, input.correlationId);
      return { correlationId: input.correlationId, state: input.decision, automaticInvoiceCreation: false as const, automaticPayment: false as const };
    }),
});
