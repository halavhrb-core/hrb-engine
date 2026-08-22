import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { enterpriseProcedure, router } from "../_core/trpc";
import { requireDb, resolveTenantId } from "./_helpers";

const auditEvidenceProcedure = enterpriseProcedure("accounting", "accounting");
const reconciliationStatus = z.enum(["unmatched", "explained", "resolved", "written_off"]);
const pendingEventStatus = z.enum(["pending", "needs_document", "posted", "dismissed"]);
const pendingEventType = z.enum(["voice", "message", "transfer", "document", "manual"]);
const currency = z.string().trim().regex(/^[A-Z]{3}$/).default("SAR");

type Row = Record<string, unknown>;

async function rows<T = Row>(statement: ReturnType<typeof sql>): Promise<T[]> {
  const db = await requireDb();
  const result = await db.execute(statement);
  return (result.rows ?? []) as T[];
}

function requireUpdated<T>(updated: T[], message: string): T {
  const row = updated[0];
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message });
  return row;
}

export const auditEvidenceRouter = router({
  listReconciliation: auditEvidenceProcedure
    .input(z.object({
      status: reconciliationStatus.optional(),
      limit: z.number().int().min(1).max(200).default(50),
    }).optional())
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const limit = input?.limit ?? 50;
      if (input?.status) {
        return rows(sql`
          SELECT * FROM reconciliation_items
          WHERE tenant_id = ${tenantId} AND status = ${input.status}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit}
        `);
      }
      return rows(sql`
        SELECT * FROM reconciliation_items
        WHERE tenant_id = ${tenantId}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit}
      `);
    }),

  createReconciliation: auditEvidenceProcedure
    .input(z.object({
      bankAccountRef: z.string().trim().min(1).max(128),
      statementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      amount: z.number().finite(),
      currency,
      description: z.string().trim().max(2_000).optional(),
      journalEntryId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const inserted = await rows<{ id: number; status: string }>(sql`
        INSERT INTO reconciliation_items
          (tenant_id, bank_account_ref, statement_date, amount, currency,
           description, journal_entry_id, status)
        VALUES
          (${tenantId}, ${input.bankAccountRef}, ${input.statementDate ?? null},
           ${input.amount}, ${input.currency}, ${input.description ?? null},
           ${input.journalEntryId ?? null}, 'unmatched')
        RETURNING id, status
      `);
      return requireUpdated(inserted, "تعذر إنشاء بند المطابقة");
    }),

  explainReconciliation: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive(), explanation: z.string().trim().min(5).max(2_000) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string }>(sql`
        UPDATE reconciliation_items
        SET status = 'explained', explanation = ${input.explanation},
            resolved_by = NULL, resolved_at = NULL
        WHERE id = ${input.id} AND tenant_id = ${tenantId} AND status = 'unmatched'
        RETURNING id, status
      `);
      return requireUpdated(updated, "بند المطابقة غير موجود أو لا يقبل الشرح");
    }),

  resolveReconciliation: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string; resolved_by: number }>(sql`
        UPDATE reconciliation_items
        SET status = 'resolved', resolved_by = ${ctx.user.id}, resolved_at = NOW()
        WHERE id = ${input.id} AND tenant_id = ${tenantId}
          AND status IN ('unmatched', 'explained')
        RETURNING id, status, resolved_by
      `);
      return requireUpdated(updated, "بند المطابقة غير موجود أو مغلق سابقًا");
    }),

  writeOffReconciliation: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive(), explanation: z.string().trim().min(5).max(2_000) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string }>(sql`
        UPDATE reconciliation_items
        SET status = 'written_off', explanation = ${input.explanation},
            resolved_by = ${ctx.user.id}, resolved_at = NOW()
        WHERE id = ${input.id} AND tenant_id = ${tenantId}
          AND status IN ('unmatched', 'explained')
        RETURNING id, status
      `);
      return requireUpdated(updated, "بند المطابقة غير موجود أو مغلق سابقًا");
    }),

  listPendingEvents: auditEvidenceProcedure
    .input(z.object({
      status: pendingEventStatus.optional(),
      limit: z.number().int().min(1).max(200).default(100),
    }).optional())
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const limit = input?.limit ?? 100;
      if (input?.status) {
        return rows(sql`
          SELECT * FROM pending_events
          WHERE tenant_id = ${tenantId} AND status = ${input.status}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit}
        `);
      }
      return rows(sql`
        SELECT * FROM pending_events
        WHERE tenant_id = ${tenantId}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit}
      `);
    }),

  createPendingEvent: auditEvidenceProcedure
    .input(z.object({
      eventType: pendingEventType,
      sourceRef: z.string().trim().min(1).max(255).optional(),
      summary: z.string().trim().min(1).max(2_000),
      amount: z.number().finite().nonnegative().optional(),
      currency,
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      if (input.eventType === "voice") {
        if (!input.sourceRef || !/^[A-Za-z0-9_-]{1,64}$/.test(input.sourceRef)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "مرجع التسجيل الصوتي مطلوب" });
        }
        const verified = await rows<{ correlation_id: string }>(sql`
          SELECT correlation_id FROM voice_recordings
          WHERE tenant_id = ${tenantId}
            AND user_id = ${ctx.user.id}
            AND correlation_id = ${input.sourceRef}
            AND status = 'completed'
          LIMIT 1
        `);
        if (!verified[0]) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "لا يمكن إنشاء واقعة صوتية قبل اكتمال التسجيل المصرح به",
          });
        }
      }

      const inserted = await rows<{ id: number; status: string }>(sql`
        INSERT INTO pending_events
          (tenant_id, event_type, source_ref, summary, amount, currency,
           status, created_by)
        VALUES
          (${tenantId}, ${input.eventType}, ${input.sourceRef ?? null},
           ${input.summary}, ${input.amount ?? null}, ${input.currency},
           'pending', ${ctx.user.id})
        RETURNING id, status
      `);
      return requireUpdated(inserted, "تعذر إنشاء الواقعة المعلّقة");
    }),

  markPendingEventNeedsDocument: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string }>(sql`
        UPDATE pending_events
        SET status = 'needs_document'
        WHERE id = ${input.id} AND tenant_id = ${tenantId} AND status = 'pending'
        RETURNING id, status
      `);
      return requireUpdated(updated, "الواقعة غير موجودة أو لا تقبل هذه الحالة");
    }),

  postPendingEvent: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive(), resolvedRef: z.string().trim().min(1).max(255) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string }>(sql`
        UPDATE pending_events
        SET status = 'posted', resolved_ref = ${input.resolvedRef}, resolved_at = NOW()
        WHERE id = ${input.id} AND tenant_id = ${tenantId}
          AND status IN ('pending', 'needs_document')
        RETURNING id, status
      `);
      return requireUpdated(updated, "الواقعة غير موجودة أو مغلقة سابقًا");
    }),

  dismissPendingEvent: auditEvidenceProcedure
    .input(z.object({ id: z.number().int().positive(), resolutionRef: z.string().trim().min(3).max(255) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = await rows<{ id: number; status: string }>(sql`
        UPDATE pending_events
        SET status = 'dismissed', resolved_ref = ${input.resolutionRef}, resolved_at = NOW()
        WHERE id = ${input.id} AND tenant_id = ${tenantId}
          AND status IN ('pending', 'needs_document')
        RETURNING id, status
      `);
      return requireUpdated(updated, "الواقعة غير موجودة أو مغلقة سابقًا");
    }),
});
