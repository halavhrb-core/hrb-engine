import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";
import { retailPartnerAccessRouter } from "./retailPartnerAccess";
import { retailClosureWorkerRouter } from "./retailClosureWorker";
import { retailVisualControlRouter } from "./retailVisualControl";
import { retailPaymentSimulationRouter } from "./retailPaymentSimulation";

type TeamKey = "RECEIVING" | "COLD_CHAIN" | "BEVERAGES" | "SHELF_GROCERY" | "WAREHOUSE" | "CASHIER_POS" | "ACCOUNTING_RECONCILIATION" | "VEHICLE_DELIVERY" | "EVIDENCE_REVIEW";
type SiteType = "STORE" | "WAREHOUSE" | "VEHICLE";
type ZoneTemplate = { ref: string; type: string; team: TeamKey };

const DEFAULT_ZONES: Record<SiteType, readonly ZoneTemplate[]> = {
  STORE: [
    { ref: "AUTO-RECEIVING", type: "RECEIVING", team: "RECEIVING" },
    { ref: "AUTO-COLD-ROOM", type: "COLD_ROOM", team: "COLD_CHAIN" },
    { ref: "AUTO-FREEZER", type: "FREEZER", team: "COLD_CHAIN" },
    { ref: "AUTO-BEVERAGES", type: "BEVERAGES", team: "BEVERAGES" },
    { ref: "AUTO-SHELVES", type: "AISLE", team: "SHELF_GROCERY" },
    { ref: "AUTO-CASHIER", type: "CASHIER", team: "CASHIER_POS" },
    { ref: "AUTO-BACKROOM", type: "BACKROOM", team: "SHELF_GROCERY" },
  ],
  WAREHOUSE: [
    { ref: "AUTO-RECEIVING", type: "RECEIVING", team: "RECEIVING" },
    { ref: "AUTO-WAREHOUSE-BINS", type: "WAREHOUSE_BIN", team: "WAREHOUSE" },
    { ref: "AUTO-COLD-ROOM", type: "COLD_ROOM", team: "COLD_CHAIN" },
  ],
  VEHICLE: [{ ref: "AUTO-VEHICLE-CARGO", type: "VEHICLE_CARGO", team: "VEHICLE_DELIVERY" }],
};

function requireOwner(ctx: { user: { id: number; role?: string; tenantRole?: string | null } | null | undefined }) {
  const membershipRole = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner", "business_owner"].includes(membershipRole || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_OPERATION_REQUIRED" });
  }
  return ctx.user;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, entityId: string, metadata: Record<string, unknown>) {
  await recordAuditEvent({ userId: ctx.user.id, tenantId: ctx.tenantId, action, entityType: "retail_closure", entityId, metadata, auditStatus: "success" });
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export const retailClosureAutomationRouter = router({
  partnerAccess: retailPartnerAccessRouter,
  worker: retailClosureWorkerRouter,
  visual: retailVisualControlRouter,
  paymentSimulation: retailPaymentSimulationRouter,

  listSessions: admittedTenantProcedure.query(async ({ ctx }) => {
    requireOwner(ctx); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT closure_id,business_label,status,required_source_classes,required_connector_keys,source_cutoff_at,created_at,updated_at
      FROM retail_closure_sessions WHERE tenant_id=${ctx.tenantId} ORDER BY created_at DESC LIMIT 100
    `)).rows;
  }),

  seedDefaultZones: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      requireOwner(ctx); const db = await dbOrThrow();
      const sites = await db.execute(sql`
        SELECT site_id,site_type FROM retail_closure_sites
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid ORDER BY site_ref
      `);
      if (sites.rows.length === 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_CLOSURE_SITES_REQUIRED" });
      let candidates = 0;
      for (const site of sites.rows as Array<{ site_id: string; site_type: SiteType }>) {
        for (const template of DEFAULT_ZONES[site.site_type] ?? []) {
          candidates += 1;
          await db.execute(sql`
            INSERT INTO retail_closure_zones (zone_id,tenant_id,closure_id,site_id,zone_ref,zone_type,default_team_key)
            VALUES (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${site.site_id}::uuid,${template.ref},${template.type},${template.team})
            ON CONFLICT (tenant_id,closure_id,site_id,zone_ref) DO NOTHING
          `);
        }
      }
      await audit(ctx, "retail_closure_default_zones_seeded", input.closureId, { siteCount: sites.rows.length, zoneCandidates: candidates, idempotent: true });
      return { siteCount: sites.rows.length, zoneCandidates: candidates, idempotent: true as const };
    }),

  verifySiteFromEvidence: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), siteId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      requireOwner(ctx); const db = await dbOrThrow();
      const state = await db.execute(sql`
        SELECT s.canonical_link_status,
               count(DISTINCT t.task_id)::int AS task_total,
               count(DISTINCT t.task_id) FILTER (WHERE t.status='VERIFIED')::int AS task_verified,
               count(DISTINCT d.discrepancy_id) FILTER (WHERE d.status IN ('OPEN','REVIEW_REQUIRED'))::int AS open_discrepancies
        FROM retail_closure_sites s
        LEFT JOIN retail_closure_tasks t ON t.tenant_id=s.tenant_id AND t.closure_id=s.closure_id AND t.site_id=s.site_id
        LEFT JOIN retail_closure_discrepancies d ON d.tenant_id=s.tenant_id AND d.closure_id=s.closure_id AND d.site_id=s.site_id
        WHERE s.tenant_id=${ctx.tenantId} AND s.closure_id=${input.closureId}::uuid AND s.site_id=${input.siteId}::uuid
        GROUP BY s.canonical_link_status
      `);
      const row = state.rows[0] as { canonical_link_status?: string; task_total?: number; task_verified?: number; open_discrepancies?: number } | undefined;
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_SITE_NOT_FOUND" });
      const gates = {
        canonical: row.canonical_link_status === "VERIFIED",
        tasks: Number(row.task_total ?? 0) > 0 && Number(row.task_total ?? 0) === Number(row.task_verified ?? 0),
        discrepancies: Number(row.open_discrepancies ?? 0) === 0,
      };
      if (!Object.values(gates).every(Boolean)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_SITE_EVIDENCE_GATES_NOT_SATISFIED" });
      await db.execute(sql`
        UPDATE retail_closure_sites SET status='VERIFIED',updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND site_id=${input.siteId}::uuid
      `);
      await audit(ctx, "retail_closure_site_verified", input.closureId, { siteId: input.siteId, gates });
      return { siteId: input.siteId, status: "VERIFIED" as const, gates };
    }),

  estimateRemaining: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), minimumSamplesPerTeam: z.number().int().min(2).max(20).default(3) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const historical = await db.execute(sql`
        SELECT team_key,EXTRACT(EPOCH FROM (completed_at-created_at))/60.0 AS duration_minutes
        FROM retail_closure_tasks
        WHERE tenant_id=${ctx.tenantId} AND status='VERIFIED' AND completed_at IS NOT NULL
          AND completed_at >= created_at AND completed_at-created_at <= interval '14 days'
        ORDER BY completed_at DESC LIMIT 5000
      `);
      const remaining = await db.execute(sql`
        SELECT team_key,count(*)::int remaining FROM retail_closure_tasks
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status <> 'VERIFIED'
        GROUP BY team_key
      `);
      const byTeam = new Map<string, number[]>();
      for (const row of historical.rows as Array<{ team_key: string; duration_minutes: unknown }>) {
        const value = Number(row.duration_minutes); if (!Number.isFinite(value) || value < 0) continue;
        const values = byTeam.get(row.team_key) ?? []; values.push(value); byTeam.set(row.team_key, values);
      }
      const missingTeams: string[] = [];
      const teamEstimates = (remaining.rows as Array<{ team_key: string; remaining: number }>).map((row) => {
        const samples = byTeam.get(row.team_key) ?? []; const teamMedian = median(samples);
        if (samples.length < input.minimumSamplesPerTeam || teamMedian === null) missingTeams.push(row.team_key);
        return { teamKey: row.team_key, remainingTasks: Number(row.remaining), measuredSamples: samples.length, medianMinutesPerTask: teamMedian, estimatedTeamMinutes: teamMedian === null ? null : Math.ceil(teamMedian * Number(row.remaining)) };
      });
      if (remaining.rows.length === 0) return { state: "COMPLETE" as const, estimatedMinutes: 0, method: "MEASURED_TEAM_MEDIAN_PARALLEL" as const, teamEstimates, missingTeams: [] };
      if (missingTeams.length > 0) return { state: "INSUFFICIENT_EVIDENCE" as const, estimatedMinutes: null, method: "MEASURED_TEAM_MEDIAN_PARALLEL" as const, minimumSamplesPerTeam: input.minimumSamplesPerTeam, teamEstimates, missingTeams: Array.from(new Set(missingTeams)) };
      const estimatedMinutes = Math.max(...teamEstimates.map(item => Number(item.estimatedTeamMinutes ?? 0)));
      const totalSamples = teamEstimates.reduce((sum, item) => sum + item.measuredSamples, 0);
      return { state: "MEASURED_ESTIMATE" as const, estimatedMinutes, method: "MEASURED_TEAM_MEDIAN_PARALLEL" as const, confidence: totalSamples >= 50 ? "HIGH" as const : totalSamples >= 20 ? "MEDIUM" as const : "LOW" as const, measuredSamples: totalSamples, teamEstimates, missingTeams: [] };
    }),
});