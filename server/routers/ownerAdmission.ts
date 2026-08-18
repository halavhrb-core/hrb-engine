import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { platformOwnerProcedure, router, tenantProcedure } from "../_core/trpc";
import { resolveTenantId } from "../_core/tenant";

const OWNER_PURPOSES = [
  "owner.data.read",
  "owner.data.write",
  "owner.data.submit",
] as const;

const DRAFT_SECTIONS = [
  "business_profile",
  "legal_documents",
  "bank_accounts",
  "tax_registration",
  "primary_contacts",
  "business_addresses",
] as const;

const ownerPurposeSchema = z.enum(OWNER_PURPOSES);
const draftSectionSchema = z.enum(DRAFT_SECTIONS);
const payloadSchema = z
  .record(z.string(), z.unknown())
  .refine(value => Buffer.byteLength(JSON.stringify(value), "utf8") <= 64 * 1024, {
    message: "حجم بيانات القسم يتجاوز 64KB",
  });

type OwnerPurpose = (typeof OWNER_PURPOSES)[number];
type DraftSection = (typeof DRAFT_SECTIONS)[number];
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

interface AdmissionRow {
  admission_id: string;
  tenant_id: string;
  granted_to: number;
  purposes: string[];
  legal_basis: string;
  version: number;
  created_at: Date;
  expires_at: Date;
}

interface DraftRow {
  draft_id: string;
  tenant_id: string;
  actor_id: number;
  section_key: DraftSection;
  payload: Record<string, unknown>;
  version: number;
  created_at: Date;
  updated_at: Date;
  submitted_at: Date | null;
}

export interface OwnerDraft {
  draftId: string;
  tenantId: string;
  actorId: number;
  sectionKey: DraftSection;
  payload: Record<string, unknown>;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  submittedAt: Date | null;
}

function requireDb(db: Awaited<ReturnType<typeof getDb>>): Database {
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متاحة — لم يتم حفظ أي بيانات",
    });
  }
  return db;
}

function mapDraft(row: DraftRow): OwnerDraft {
  return {
    draftId: String(row.draft_id),
    tenantId: row.tenant_id,
    actorId: Number(row.actor_id),
    sectionKey: row.section_key,
    payload: row.payload ?? {},
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
  };
}

function computeAuditHash(
  previousHash: string,
  event: Record<string, unknown>,
): string {
  return createHash("sha256")
    .update(JSON.stringify({ previousHash, ...event }))
    .digest("hex");
}

/**
 * Append to the canonical audit_trail hash chain.
 * A per-tenant PostgreSQL advisory transaction lock prevents two concurrent
 * owner-admission events from selecting the same chain head.
 */
async function appendAudit(
  tx: Transaction,
  input: {
    tenantId: string;
    actorId: number;
    action: string;
    entityId?: string | null;
    correlationId: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.tenantId}))`);

  const previous = await tx.execute(sql`
    SELECT hash_chain
      FROM audit_trail
     WHERE tenant_id = ${input.tenantId}
       AND hash_chain IS NOT NULL
     ORDER BY id DESC
     LIMIT 1
  `);
  const previousRow = previous.rows[0] as { hash_chain?: string | null } | undefined;
  const previousHash = previousRow?.hash_chain ?? "0".repeat(64);
  const event = {
    action: input.action,
    entityType: "owner_onboarding",
    entityId: input.entityId ?? null,
    actorId: input.actorId,
    correlationId: input.correlationId,
    metadata: input.metadata ?? {},
  };
  const hash = computeAuditHash(previousHash, event);
  const metadataJson = JSON.stringify(input.metadata ?? {});

  await tx.execute(sql`
    INSERT INTO audit_trail
      (tenant_id, actor_id, action, entity_type, entity_id, new_value, correlation_id, hash_chain)
    VALUES
      (${input.tenantId}, ${String(input.actorId)}, ${input.action}, 'owner_onboarding',
       ${input.entityId ?? null}, ${metadataJson}::jsonb, ${input.correlationId}, ${hash})
  `);
}

export async function assertOwnerDataAdmission(
  db: Database,
  tenantId: string,
  actorId: number,
  purpose: OwnerPurpose,
): Promise<AdmissionRow> {
  const result = await db.execute(sql`
    SELECT admission_id::text, tenant_id, granted_to, purposes, legal_basis,
           version, created_at, expires_at
      FROM owner_data_admissions
     WHERE tenant_id = ${tenantId}
       AND granted_to = ${actorId}
       AND revoked_at IS NULL
       AND expires_at > NOW()
       AND purposes @> string_to_array(${purpose}, ',')
     ORDER BY created_at DESC
     LIMIT 1
  `);
  const row = result.rows[0] as unknown as AdmissionRow | undefined;
  if (!row) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "قبول بيانات المالك غير مفعل أو منتهي لهذا الإجراء",
    });
  }
  return row;
}

function ownerAdmissionProcedure(purpose: OwnerPurpose) {
  return tenantProcedure.use(async ({ ctx, next }) => {
    const db = requireDb(await getDb());
    const admission = await assertOwnerDataAdmission(
      db,
      ctx.tenantId,
      Number(ctx.user.id),
      purpose,
    );
    return next({
      ctx: {
        ...ctx,
        ownerAdmission: admission,
      },
    });
  });
}

async function grantAdmission(
  db: Database,
  input: {
    tenantId: string;
    grantedBy: number;
    grantedTo: number;
    purposes: readonly OwnerPurpose[];
    ttlHours: number;
    legalBasis: string;
  },
): Promise<AdmissionRow> {
  return db.transaction(async tx => {
    const purposeCsv = input.purposes.join(",");
    const correlationId = `owner_${randomUUID()}`;
    const result = await tx.execute(sql`
      INSERT INTO owner_data_admissions
        (tenant_id, granted_by, granted_to, purposes, legal_basis, expires_at)
      VALUES
        (${input.tenantId}, ${input.grantedBy}, ${input.grantedTo},
         string_to_array(${purposeCsv}, ','), ${input.legalBasis},
         NOW() + (${input.ttlHours} * INTERVAL '1 hour'))
      RETURNING admission_id::text, tenant_id, granted_to, purposes, legal_basis,
                version, created_at, expires_at
    `);
    const row = result.rows[0] as unknown as AdmissionRow | undefined;
    if (!row) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذر إنشاء قبول بيانات المالك" });
    }

    await appendAudit(tx, {
      tenantId: input.tenantId,
      actorId: input.grantedBy,
      action: "owner_data_admission_granted",
      entityId: String(row.admission_id),
      correlationId,
      metadata: {
        grantedTo: input.grantedTo,
        purposes: input.purposes,
        expiresAt: row.expires_at,
        legalBasis: input.legalBasis,
      },
    });
    return row;
  });
}

export const ownerAdmissionRouter = router({
  status: tenantProcedure.query(async ({ ctx }) => {
    const db = requireDb(await getDb());
    const result = await db.execute(sql`
      SELECT admission_id::text, purposes, legal_basis, created_at, expires_at
        FROM owner_data_admissions
       WHERE tenant_id = ${ctx.tenantId}
         AND granted_to = ${Number(ctx.user.id)}
         AND revoked_at IS NULL
         AND expires_at > NOW()
       ORDER BY expires_at DESC
    `);
    const rows = result.rows as unknown as Array<Pick<AdmissionRow,
      "admission_id" | "purposes" | "legal_basis" | "created_at" | "expires_at">>;
    const purposes = Array.from(new Set(rows.flatMap(row => row.purposes ?? [])));
    return {
      active: rows.length > 0,
      purposes,
      expiresAt: rows[0]?.expires_at ?? null,
      legalBasis: rows[0]?.legal_basis ?? null,
    };
  }),

  /** Platform owner can authorize the current signed-in identity without exposing tenantId in the request body. */
  grantSelf: platformOwnerProcedure
    .input(z.object({
      purposes: z.array(ownerPurposeSchema).min(1).max(OWNER_PURPOSES.length).default([...OWNER_PURPOSES]),
      ttlHours: z.number().int().min(1).max(168).optional(),
      legalBasis: z.string().trim().min(3).max(160).default("owner_onboarding_authorization"),
    }).optional())
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const ttlHours = input?.ttlHours
        ?? Number.parseInt(process.env.HRB_ADMISSION_DEFAULT_TTL_HOURS ?? "24", 10);
      const safeTtl = Number.isFinite(ttlHours) && ttlHours >= 1 && ttlHours <= 168 ? ttlHours : 24;
      const tenantId = resolveTenantId(ctx.user);
      const row = await grantAdmission(db, {
        tenantId,
        grantedBy: Number(ctx.user.id),
        grantedTo: Number(ctx.user.id),
        purposes: input?.purposes ?? OWNER_PURPOSES,
        ttlHours: safeTtl,
        legalBasis: input?.legalBasis ?? "owner_onboarding_authorization",
      });
      return {
        admissionId: String(row.admission_id),
        active: true as const,
        purposes: row.purposes,
        expiresAt: row.expires_at,
      };
    }),

  /** Explicit cross-tenant administration; target identity must already belong to the selected tenant. */
  grantUser: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      userId: z.number().int().positive(),
      purposes: z.array(ownerPurposeSchema).min(1).max(OWNER_PURPOSES.length).default([...OWNER_PURPOSES]),
      ttlHours: z.number().int().min(1).max(168).default(24),
      legalBasis: z.string().trim().min(3).max(160).default("owner_onboarding_authorization"),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const membership = await db.execute(sql`
        SELECT id
          FROM users
         WHERE id = ${input.userId}
           AND tenant_id = ${input.tenantId}
           AND status = 'active'
         LIMIT 1
      `);
      if (!membership.rows[0]) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "المستخدم النشط غير مرتبط بالمؤسسة المحددة",
        });
      }
      const row = await grantAdmission(db, {
        tenantId: input.tenantId,
        grantedBy: Number(ctx.user.id),
        grantedTo: input.userId,
        purposes: input.purposes,
        ttlHours: input.ttlHours,
        legalBasis: input.legalBasis,
      });
      return {
        admissionId: String(row.admission_id),
        active: true as const,
        purposes: row.purposes,
        expiresAt: row.expires_at,
      };
    }),

  loadDraft: ownerAdmissionProcedure("owner.data.read")
    .input(z.object({ sectionKey: draftSectionSchema }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      return db.transaction(async tx => {
        const result = await tx.execute(sql`
          SELECT draft_id::text, tenant_id, actor_id, section_key, payload,
                 version, created_at, updated_at, submitted_at
            FROM owner_onboarding_drafts
           WHERE tenant_id = ${ctx.tenantId}
             AND actor_id = ${Number(ctx.user.id)}
             AND section_key = ${input.sectionKey}
           LIMIT 1
        `);
        const row = result.rows[0] as unknown as DraftRow | undefined;
        const correlationId = `owner_${randomUUID()}`;
        await appendAudit(tx, {
          tenantId: ctx.tenantId,
          actorId: Number(ctx.user.id),
          action: "owner_onboarding_draft_read",
          entityId: row ? String(row.draft_id) : null,
          correlationId,
          metadata: { sectionKey: input.sectionKey, found: Boolean(row) },
        });
        return row ? mapDraft(row) : null;
      });
    }),

  listDrafts: ownerAdmissionProcedure("owner.data.read")
    .query(async ({ ctx }) => {
      const db = requireDb(await getDb());
      return db.transaction(async tx => {
        const result = await tx.execute(sql`
          SELECT draft_id::text, tenant_id, actor_id, section_key, payload,
                 version, created_at, updated_at, submitted_at
            FROM owner_onboarding_drafts
           WHERE tenant_id = ${ctx.tenantId}
             AND actor_id = ${Number(ctx.user.id)}
           ORDER BY updated_at DESC
        `);
        const drafts = (result.rows as unknown as DraftRow[]).map(mapDraft);
        await appendAudit(tx, {
          tenantId: ctx.tenantId,
          actorId: Number(ctx.user.id),
          action: "owner_onboarding_drafts_listed",
          correlationId: `owner_${randomUUID()}`,
          metadata: { count: drafts.length },
        });
        return drafts;
      });
    }),

  saveDraft: ownerAdmissionProcedure("owner.data.write")
    .input(z.object({
      sectionKey: draftSectionSchema,
      payload: payloadSchema,
      expectedVersion: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      return db.transaction(async tx => {
        const existingResult = await tx.execute(sql`
          SELECT draft_id::text, version, submitted_at
            FROM owner_onboarding_drafts
           WHERE tenant_id = ${ctx.tenantId}
             AND actor_id = ${Number(ctx.user.id)}
             AND section_key = ${input.sectionKey}
           FOR UPDATE
        `);
        const existing = existingResult.rows[0] as
          | { draft_id: string; version: number; submitted_at: Date | null }
          | undefined;

        if (existing?.submitted_at) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "تم إرسال هذا القسم؛ أنشئ تصحيحاً عبر مسار المراجعة بدلاً من تعديل السجل المرسل",
          });
        }
        if (existing && input.expectedVersion !== undefined && Number(existing.version) !== input.expectedVersion) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `تعارض نسخة المسودة: المتوقع ${input.expectedVersion} والحالي ${existing.version}`,
          });
        }
        if (!existing && input.expectedVersion !== undefined) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "المسودة المتوقعة غير موجودة؛ أعد تحميل القسم قبل الحفظ",
          });
        }

        const payloadJson = JSON.stringify(input.payload);
        const savedResult = existing
          ? await tx.execute(sql`
              UPDATE owner_onboarding_drafts
                 SET payload = ${payloadJson}::jsonb,
                     version = version + 1,
                     updated_at = NOW()
               WHERE tenant_id = ${ctx.tenantId}
                 AND actor_id = ${Number(ctx.user.id)}
                 AND section_key = ${input.sectionKey}
               RETURNING draft_id::text, tenant_id, actor_id, section_key, payload,
                         version, created_at, updated_at, submitted_at
            `)
          : await tx.execute(sql`
              INSERT INTO owner_onboarding_drafts
                (tenant_id, actor_id, section_key, payload)
              VALUES
                (${ctx.tenantId}, ${Number(ctx.user.id)}, ${input.sectionKey}, ${payloadJson}::jsonb)
              RETURNING draft_id::text, tenant_id, actor_id, section_key, payload,
                        version, created_at, updated_at, submitted_at
            `);
        const row = savedResult.rows[0] as unknown as DraftRow | undefined;
        if (!row) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذر حفظ مسودة بيانات المالك" });
        }
        const draft = mapDraft(row);
        await appendAudit(tx, {
          tenantId: ctx.tenantId,
          actorId: Number(ctx.user.id),
          action: "owner_onboarding_draft_saved",
          entityId: draft.draftId,
          correlationId: `owner_${randomUUID()}`,
          metadata: { sectionKey: input.sectionKey, version: draft.version },
        });
        return draft;
      });
    }),

  submitDraft: ownerAdmissionProcedure("owner.data.submit")
    .input(z.object({
      sectionKey: draftSectionSchema,
      version: z.number().int().positive(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      return db.transaction(async tx => {
        const result = await tx.execute(sql`
          UPDATE owner_onboarding_drafts
             SET submitted_at = NOW(), updated_at = NOW()
           WHERE tenant_id = ${ctx.tenantId}
             AND actor_id = ${Number(ctx.user.id)}
             AND section_key = ${input.sectionKey}
             AND version = ${input.version}
             AND submitted_at IS NULL
           RETURNING draft_id::text, tenant_id, actor_id, section_key, payload,
                     version, created_at, updated_at, submitted_at
        `);
        const row = result.rows[0] as unknown as DraftRow | undefined;
        if (!row) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "تعذر الإرسال: المسودة غير موجودة أو تغيرت نسختها أو سبق إرسالها",
          });
        }
        const draft = mapDraft(row);
        await appendAudit(tx, {
          tenantId: ctx.tenantId,
          actorId: Number(ctx.user.id),
          action: "owner_onboarding_draft_submitted",
          entityId: draft.draftId,
          correlationId: `owner_${randomUUID()}`,
          metadata: { sectionKey: input.sectionKey, version: draft.version },
        });
        return draft;
      });
    }),
});
