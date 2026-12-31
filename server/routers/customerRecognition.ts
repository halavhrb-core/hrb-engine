import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  classifyCustomerIdentifier,
  ESTABLISHMENT_CAPABILITIES,
  establishmentAlerts,
  normalizeActivityName,
  planManualActivity,
  type EstablishmentActivity,
} from "../../shared/customerRecognition";
import { router, tenantProcedure } from "../_core/trpc";
import { getDb } from "../db";

function hashIdentifier(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

function requireAdmin(role: string) {
  if (role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "تعرّف العميل يتطلب مدير المؤسسة" });
  }
}

async function loadActivities(db: Awaited<ReturnType<typeof requireDb>>, tenantId: string, recognitionId: string) {
  const result = await db.execute(sql`
    SELECT name, source, note
    FROM establishment_activities
    WHERE tenant_id = ${tenantId} AND recognition_id = ${recognitionId}::uuid
    ORDER BY created_at, id
  `);
  return result.rows as EstablishmentActivity[];
}

export const customerRecognitionRouter = router({
  status: tenantProcedure.query(() => ({
    capabilities: ESTABLISHMENT_CAPABILITIES,
    governmentLookupPerformed: false,
    wathqRegistrationPerformed: false,
  })),

  recognize: tenantProcedure
    .input(z.object({ identifier: z.string().trim().min(1).max(32) }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user.role);
      const classified = classifyCustomerIdentifier(input.identifier);
      if (!classified) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "أدخل رقم هوية أو رقم سجل موحد أو سجلاً تجارياً من 10 أرقام" });
      }
      const db = await requireDb();
      const identifierHash = hashIdentifier(classified.normalized);
      const existing = await db.execute(sql`
        SELECT id, identifier_kind AS "identifierKind"
        FROM customer_recognitions
        WHERE tenant_id = ${ctx.tenantId} AND identifier_hash = ${identifierHash}
        LIMIT 1
      `);
      let recognitionId = (existing.rows[0] as { id?: string } | undefined)?.id;
      if (!recognitionId) {
        recognitionId = randomUUID();
        await db.execute(sql`
          INSERT INTO customer_recognitions (id, tenant_id, identifier_kind, identifier_hash, created_by)
          VALUES (${recognitionId}::uuid, ${ctx.tenantId}, ${classified.kind}, ${identifierHash}, ${ctx.user.id})
        `);
      }
      const summary = await db.execute(sql`
        SELECT legal_name AS "legalName", sector, city, source, government_verified AS "governmentVerified"
        FROM establishment_summaries
        WHERE tenant_id = ${ctx.tenantId} AND recognition_id = ${recognitionId}::uuid
        LIMIT 1
      `);
      const activities = await loadActivities(db, ctx.tenantId, recognitionId);
      return {
        recognitionId,
        identifierKind: classified.kind,
        identifierOnFile: true,
        governmentLookupPerformed: false,
        wathqRegistrationPerformed: false,
        summary: summary.rows[0] ?? null,
        activities,
        alerts: establishmentAlerts({ hasSummary: summary.rows.length > 0, activities }),
      };
    }),

  saveSummary: tenantProcedure
    .input(z.object({
      recognitionId: z.string().uuid(),
      legalName: z.string().trim().min(2).max(255),
      sector: z.string().trim().min(2).max(120),
      city: z.string().trim().min(2).max(120),
      disclosedActivities: z.array(z.string().trim().min(1).max(180)).max(40).default([]),
    }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user.role);
      const db = await requireDb();
      const owned = await db.execute(sql`
        SELECT 1 FROM customer_recognitions
        WHERE tenant_id = ${ctx.tenantId} AND id = ${input.recognitionId}::uuid
        LIMIT 1
      `);
      if (!owned.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "العميل غير موجود داخل المؤسسة" });
      await db.execute(sql`
        INSERT INTO establishment_summaries
          (recognition_id, tenant_id, legal_name, sector, city, source, government_verified, updated_by)
        VALUES
          (${input.recognitionId}::uuid, ${ctx.tenantId}, ${input.legalName}, ${input.sector}, ${input.city}, 'MANUAL', false, ${ctx.user.id})
        ON CONFLICT (recognition_id) DO UPDATE SET
          legal_name = EXCLUDED.legal_name,
          sector = EXCLUDED.sector,
          city = EXCLUDED.city,
          source = 'MANUAL',
          government_verified = false,
          updated_by = EXCLUDED.updated_by,
          updated_at = now()
        WHERE establishment_summaries.tenant_id = ${ctx.tenantId}
      `);
      for (const rawName of input.disclosedActivities) {
        const name = normalizeActivityName(rawName);
        if (!name) continue;
        await db.execute(sql`
          INSERT INTO establishment_activities
            (id, tenant_id, recognition_id, name, source, note, created_by)
          VALUES
            (${randomUUID()}::uuid, ${ctx.tenantId}, ${input.recognitionId}::uuid, ${name}, 'DISCLOSURE', NULL, ${ctx.user.id})
          ON CONFLICT (tenant_id, recognition_id, name) DO NOTHING
        `);
      }
      const activities = await loadActivities(db, ctx.tenantId, input.recognitionId);
      return {
        governmentVerified: false,
        activities,
        alerts: establishmentAlerts({ hasSummary: true, activities }),
      };
    }),

  addManualActivity: tenantProcedure
    .input(z.object({
      recognitionId: z.string().uuid(),
      name: z.string().trim().min(1).max(180),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user.role);
      const db = await requireDb();
      const owned = await db.execute(sql`
        SELECT 1 FROM customer_recognitions
        WHERE tenant_id = ${ctx.tenantId} AND id = ${input.recognitionId}::uuid
        LIMIT 1
      `);
      if (!owned.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "العميل غير موجود داخل المؤسسة" });
      const existing = await loadActivities(db, ctx.tenantId, input.recognitionId);
      const planned = planManualActivity(existing, input.name, input.note);
      if (!planned.ok) {
        throw new TRPCError({
          code: planned.reason === "DUPLICATE" ? "CONFLICT" : "BAD_REQUEST",
          message: planned.reason === "DUPLICATE" ? "هذا النشاط مسجّل مسبقاً" : "اسم النشاط مطلوب",
        });
      }
      await db.execute(sql`
        INSERT INTO establishment_activities
          (id, tenant_id, recognition_id, name, source, note, created_by)
        VALUES
          (${randomUUID()}::uuid, ${ctx.tenantId}, ${input.recognitionId}::uuid, ${planned.activity.name}, 'MANUAL', ${planned.activity.note}, ${ctx.user.id})
      `);
      const activities = await loadActivities(db, ctx.tenantId, input.recognitionId);
      const summary = await db.execute(sql`
        SELECT 1 FROM establishment_summaries
        WHERE tenant_id = ${ctx.tenantId} AND recognition_id = ${input.recognitionId}::uuid
        LIMIT 1
      `);
      return {
        activity: planned.activity,
        alerts: establishmentAlerts({ hasSummary: summary.rows.length > 0, activities }),
      };
    }),
});
