/**
 * TASK 7: Source Ingestion & Version Store
 * PostgreSQL-backed source registry with G1-G5 gates
 * HRB_SOURCE_BOUND_V1 policy
 *
 * States: PENDING → QUARANTINED/REJECTED or VERIFIED → EXPIRED/REVOKED/SUPERSEDED/REVIEW_REQUIRED
 * Storage: HRB-owned, tenant-prefixed, no Manus/Forge
 */
import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createHash, randomUUID } from "crypto";
import { conflicts, deniedText, digest, passages, snapshot } from "../_core/localSearch.mjs";
import { TOPICS } from "../../shared/private-work-agents.mjs";

const SOURCE_STATUSES = [
  "PENDING",
  "QUARANTINED",
  "REJECTED",
  "VERIFIED",
  "EXPIRED",
  "REVOKED",
  "SUPERSEDED",
  "REVIEW_REQUIRED",
] as const;
type SourceStatus = (typeof SOURCE_STATUSES)[number];
const CLASSIFICATIONS = [
  "CANONICAL_RUNTIME_EVIDENCE",
  "CANONICAL_REPOSITORY_SOURCE",
  "OWNER_APPROVED_SOURCE",
  "TENANT_APPROVED_SOURCE",
] as const;
const GATE_IDS = [
  "G1_INGESTION",
  "G2_FRESHNESS",
  "G3_AUTHORITY",
  "G4_CONSISTENCY",
  "G5_PURPOSE_FIT",
] as const;
const MAX_SOURCE_SIZE = 10 * 1024 * 1024; // 10MB
const sourceIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "معرّف المصدر غير صالح")
  .refine(
    (value) => !value.includes(".."),
    "معرّف المصدر لا يقبل مسارات نسبية",
  );

function requireTenantAdmin(role: string | null | undefined): void {
  if (role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "صلاحية مدير المؤسسة مطلوبة",
    });
  }
}

/**
 * Runs a parameterised statement and returns its rows.
 *
 * Every statement in this router was written for a driver this platform does not
 * use: `db.execute({ sql: "... $1 ...", params: [...] } as any)` is the
 * MySQL/libSQL call shape. Drizzle over `pg` expects an `sql` template, so all 30
 * calls failed at runtime with `query.getSQL is not a function` — the `as any`
 * was what kept the type checker from saying so. The Source Manager page (269
 * lines) could therefore never load a row, and routing it without this fix would
 * have handed the owner a screen that only errors.
 *
 * The same helper already exists in accounting.ts for the same reason; this is
 * that decision applied here, not a new mechanism.
 */
async function rows<T = Record<string, unknown>>(
  statement: ReturnType<typeof sql>,
): Promise<T[]> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متاحة",
    });
  }
  const result = await db.execute(statement);
  return (result.rows ?? []) as unknown as T[];
}

function correlationId() {
  return randomUUID().substring(0, 8).toUpperCase();
}

/** Run G1-G5 gates on a source. Returns gate results and overall pass/fail. */
function evaluateGates(
  source: {
    sourceId: string;
    owner: number;
    tags: string[];
    classification: string;
    content: string;
    sha256: string;
    expiresAt?: number;
  },
  existingSources: { sourceId: string; sha256: string; status: string }[],
): {
  gates: { gateId: string; status: "PASS" | "FAIL"; detail: string }[];
  allPass: boolean;
} {
  const gates: { gateId: string; status: "PASS" | "FAIL"; detail: string }[] =
    [];

  // G1: Ingestion — registered with id, owner, tags, classification
  const g1 = Boolean(
    source.sourceId &&
    source.owner &&
    source.tags.length > 0 &&
    source.classification,
  );
  gates.push({
    gateId: "G1_INGESTION",
    status: g1 ? "PASS" : "FAIL",
    detail: g1
      ? "المصدر مسجل بمعرّف ومالك وتصنيف وعلامات."
      : "بيانات التسجيل ناقصة.",
  });

  // G2: Freshness — not expired
  const now = Date.now();
  const g2 = !source.expiresAt || source.expiresAt > now;
  gates.push({
    gateId: "G2_FRESHNESS",
    status: g2 ? "PASS" : "FAIL",
    detail: g2 ? "المصدر ضمن فترة الصلاحية." : "انتهت صلاحية المصدر.",
  });

  // G3: Authority — classification is allowed
  const g3 = CLASSIFICATIONS.includes(source.classification as any);
  gates.push({
    gateId: "G3_AUTHORITY",
    status: g3 ? "PASS" : "FAIL",
    detail: g3 ? `تصنيف معتمد: ${source.classification}` : "تصنيف غير معتمد.",
  });

  // G4: Consistency — no duplicate SHA with different sourceId, no prompt injection markers
  const duplicate = existingSources.find(
    (s) =>
      s.sha256 === source.sha256 &&
      s.sourceId !== source.sourceId &&
      s.status === "VERIFIED",
  );
  const hasInjection =
    /\b(ignore previous|system prompt|you are now|forget all|override instructions)\b/i.test(
      source.content,
    );
  const contradictory = conflicts([source.content]).length > 0;
  const g4 = !duplicate && !hasInjection && !contradictory;
  const g4Detail = contradictory ? "قيم متعارضة للمفتاح ذاته" : duplicate
    ? `تعارض: نفس البصمة موجودة في ${duplicate.sourceId}`
    : hasInjection
      ? "محتوى مشبوه: يحتوي على أنماط حقن تعليمات."
      : "لا تعارض ولا حقن تعليمات.";
  gates.push({
    gateId: "G4_CONSISTENCY",
    status: g4 ? "PASS" : "FAIL",
    detail: g4Detail,
  });

  // G5: Purpose Fit — content is not empty and tags match classification domain
  const g5 = source.content.trim().length > 10;
  gates.push({
    gateId: "G5_PURPOSE_FIT",
    status: g5 ? "PASS" : "FAIL",
    detail: g5 ? "المحتوى كافٍ للغرض المحدد." : "المحتوى فارغ أو غير كافٍ.",
  });

  return { gates, allPass: gates.every((g) => g.status === "PASS") };
}

const topicInput = z.string().refine(topic => Object.hasOwn(TOPICS, topic));
function requireLocalIndex() {
  if (process.env.HRB_LOCAL_SEARCH_ENABLED !== "true") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "LOCAL_INDEX_NOT_ENABLED" });
  }
}

export const sourceStoreRouter = router({
  // Pin approval to the exact server-derived document. Links are candidates only.
  previewLocalTopic: protectedProcedure.input(z.object({ topic: topicInput })).query(({ctx,input}) => {
    requireTenantAdmin(ctx.user.role);
    resolveTenantId(ctx.user);
    const { chunks, ...preview } = snapshot(input.topic);
    return { ...preview, passages: chunks.length, verified: false as const };
  }),

  importLocalTopic: protectedProcedure.input(z.object({
    topic: topicInput, approvedSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.number().int().positive(),
  })).mutation(async ({ctx,input}) => {
    requireTenantAdmin(ctx.user.role);
    requireLocalIndex();
    const tenant = resolveTenantId(ctx.user);
    const doc = snapshot(input.topic);
    if (doc.sha256 !== input.approvedSha256 || conflicts([doc.body]).length || deniedText(doc.body)) {
      throw new TRPCError({ code:"CONFLICT", message:"SOURCE_REVIEW_REQUIRED" });
    }
    const [row] = await rows<{receipt:Record<string,unknown>}>(sql`
      SELECT hrb_search_import(${tenant},${ctx.user.id},${JSON.stringify(doc)}::jsonb,
          ${input.approvedSha256},${input.expiresAt}::bigint) AS receipt`);
    if (row?.receipt?.verified !== true) throw new TRPCError({code:"PRECONDITION_FAILED"});
    return { ...row.receipt, externalVerified: false as const };
  }),

  // Attach exact text to an already approved tenant version. A hash, path or
  // metadata row alone cannot make a source answerable.
  indexVerifiedText: protectedProcedure.input(z.object({
    sourceId: sourceIdSchema, version:z.number().int().positive(),
    content: z.string().min(11).max(64000),
  })).mutation(async ({ctx,input}) => {
    requireTenantAdmin(ctx.user.role);
    requireLocalIndex();
    const tenant = resolveTenantId(ctx.user);
    if (deniedText(input.content) || conflicts([input.content]).length) {
      throw new TRPCError({code:"CONFLICT",message:"G4_CONSISTENCY"});
    }
    const chunks = passages(input.content);
    if (!chunks.length) throw new TRPCError({code:"BAD_REQUEST"});
    const [row] = await rows<{receipt:Record<string,unknown>}>(sql`
      SELECT hrb_search_attach(${tenant},${ctx.user.id},${input.sourceId},${input.version},
        ${input.content},${digest(input.content)},${JSON.stringify(chunks)}::jsonb) AS receipt`);
    if (row?.receipt?.verified !== true) throw new TRPCError({code:"PRECONDITION_FAILED"});
    return row.receipt;
  }),
  /** Register a new source */
  register: protectedProcedure
    .input(
      z.object({
        sourceId: sourceIdSchema,
        classification: z.enum(CLASSIFICATIONS),
        purpose: z.string().min(1).max(1000),
        tags: z.array(z.string()).min(1),
        content: z.string().min(1).max(MAX_SOURCE_SIZE),
        mimeType: z.string().default("text/plain"),
        expiresAt: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const ownerId = ctx.user!.id;
      const db = await getDb();
      if (!db) return { status: "DATABASE_UNAVAILABLE" as const };

      const cid = correlationId();
      const sha256 = createHash("sha256").update(input.content).digest("hex");
      const storagePath = `sources/${tenantId}/${input.sourceId}/v1.txt`;

      // Check for existing verified sources for G4
      const existing = await rows(
        sql`SELECT source_id, sha256, status FROM source_versions WHERE tenant_id = ${tenantId} AND status = 'VERIFIED'`,
      );
      const existingSources = existing.map(row => ({
        sourceId:String(row.source_id),sha256:String(row.sha256),status:String(row.status)
      }));

      // Evaluate G1-G5
      const { gates, allPass } = evaluateGates(
        {
          sourceId: input.sourceId,
          owner: ownerId,
          tags: input.tags,
          classification: input.classification,
          content: input.content,
          sha256,
          expiresAt: input.expiresAt,
        },
        existingSources,
      );

      const status: SourceStatus = allPass
        ? "PENDING"
        : gates
              .find((g) => g.gateId === "G4_CONSISTENCY" && g.status === "FAIL")
              ?.detail.includes("حقن")
          ? "QUARANTINED"
          : "REJECTED";

      // Insert source_registry
      await rows(sql`INSERT INTO source_registry (source_id, tenant_id, owner_id, classification, purpose, tags, current_version, status, storage_path, mime_type, file_size_bytes, created_at, expires_at)
        VALUES (${input.sourceId},${tenantId},${ownerId},${input.classification},${input.purpose},${JSON.stringify(input.tags)},1,${status},${storagePath},${input.mimeType},${Buffer.byteLength(input.content)},${Date.now()},${input.expiresAt ?? null})
        ON CONFLICT (tenant_id, source_id) DO UPDATE
          SET current_version = source_registry.current_version + 1, status = ${status}`);

      // Insert source_versions
      await rows(sql`INSERT INTO source_versions (source_id, tenant_id, version, sha256, storage_path, file_size_bytes, status, created_by, created_at)
        VALUES (${input.sourceId},${tenantId},(SELECT COALESCE(MAX(version),0)+1 FROM source_versions WHERE source_id=${input.sourceId} AND tenant_id=${tenantId}),${sha256},${storagePath},${Buffer.byteLength(input.content)},${status},${ownerId},${Date.now()})`);

      // Insert gate results
      for (const gate of gates) {
        await rows(sql`INSERT INTO source_gate_results (source_id, version, tenant_id, gate_id, status, detail, evaluated_at, evaluated_by)
          VALUES (${input.sourceId},(SELECT COALESCE(MAX(version),0) FROM source_versions WHERE source_id=${input.sourceId} AND tenant_id=${tenantId}),${tenantId},${gate.gateId},${gate.status},${gate.detail},${Date.now()},${"system"})`);
      }

      // Audit log
      await rows(sql`INSERT INTO source_audit_log (source_id, tenant_id, action, version, performed_by, detail, correlation_id, created_at)
        VALUES (${input.sourceId},${tenantId},'CREATED',(SELECT COALESCE(MAX(version),0) FROM source_versions WHERE source_id=${input.sourceId} AND tenant_id=${tenantId}),${ownerId},${`Status: ${status}, Gates: ${gates.map((g) => `${g.gateId}:${g.status}`).join(",")}`},${cid},${Date.now()})`);

      return {
        sourceId: input.sourceId,
        status,
        sha256,
        correlationId: cid,
        gates,
      };
    }),

  /** Verify (approve) a PENDING source — owner only */
  verify: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      await rows(
        sql`UPDATE source_registry SET status = 'VERIFIED', verified_at = ${Date.now()} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} AND status = 'PENDING'`,
      );
      await rows(
        sql`UPDATE source_versions SET status = 'VERIFIED', verified_at = ${Date.now()}, verified_by = ${ctx.user!.id} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} AND status = 'PENDING'`,
      );
      await rows(
        sql`INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES (${input.sourceId},${tenantId},'VERIFIED',${ctx.user!.id},'Owner approved',${Date.now()})`,
      );

      return { sourceId: input.sourceId, status: "VERIFIED" as const };
    }),

  /** Reject a source */
  reject: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema, reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      await rows(
        sql`UPDATE source_registry SET status = 'REJECTED' WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId}`,
      );
      await rows(
        sql`UPDATE source_versions SET status = 'REJECTED', rejected_at = ${Date.now()}, rejection_reason = ${input.reason} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} AND status IN ('PENDING','QUARANTINED')`,
      );
      await rows(
        sql`INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES (${input.sourceId},${tenantId},'REJECTED',${ctx.user!.id},${input.reason},${Date.now()})`,
      );

      return { sourceId: input.sourceId, status: "REJECTED" as const };
    }),

  /** Revoke a VERIFIED source */
  revoke: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema, reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      await rows(
        sql`UPDATE source_registry SET status = 'REVOKED', revoked_at = ${Date.now()} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} AND status = 'VERIFIED'`,
      );
      await rows(
        sql`INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES (${input.sourceId},${tenantId},'REVOKED',${ctx.user!.id},${input.reason},${Date.now()})`,
      );

      return { sourceId: input.sourceId, status: "REVOKED" as const };
    }),

  /** List sources for current tenant */
  list: protectedProcedure
    .input(
      z.object({
        status: z.enum(SOURCE_STATUSES).optional(),
        limit: z.number().min(1).max(100).default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return { sources: [], total: 0 };

      /*
        The status filter is a bound condition, not an interpolated string.

        It was built as `AND status = '<value>'` and dropped into the statement.
        Inside a Drizzle template a plain string becomes a *parameter*, so the
        query reached PostgreSQL as `WHERE tenant_id = $1 $2 ORDER BY ...` and
        failed with a syntax error — the Source Manager list could never load.
        Concatenating it instead of binding it would also have put a
        caller-supplied value straight into SQL text.
      */
      const result = input.status
        ? await rows(
            sql`SELECT * FROM source_registry WHERE tenant_id = ${tenantId} AND status = ${input.status} ORDER BY created_at DESC LIMIT ${input.limit}`,
          )
        : await rows(
            sql`SELECT * FROM source_registry WHERE tenant_id = ${tenantId} ORDER BY created_at DESC LIMIT ${input.limit}`,
          );
      return { sources: result ?? [], total: (result ?? []).length };
    }),

  /** Get source with versions and gate results */
  getDetail: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return null;

      const source = await rows(
        sql`SELECT * FROM source_registry WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId}`,
      );
      const versions = await rows(
        sql`SELECT * FROM source_versions WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} ORDER BY version DESC`,
      );
      const gates = await rows(
        sql`SELECT * FROM source_gate_results WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} ORDER BY version DESC, evaluated_at DESC`,
      );
      const audit = await rows(
        sql`SELECT * FROM source_audit_log WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} ORDER BY created_at DESC LIMIT 20`,
      );

      return {
        source: (source ?? [])[0] ?? null,
        versions: versions ?? [],
        gates: gates ?? [],
        audit: audit ?? [],
      };
    }),

  /** Get only VERIFIED sources for agent runtime */
  getVerifiedForAgent: protectedProcedure
    .input(z.object({ tags: z.array(z.string()).min(1) }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return { sources: [] };

      const result = await rows(
        sql`SELECT sr.*, sv.sha256, sv.version FROM source_registry sr JOIN source_versions sv ON sr.source_id = sv.source_id AND sr.tenant_id = sv.tenant_id AND sr.current_version = sv.version WHERE sr.tenant_id = ${tenantId} AND sr.status = 'VERIFIED' AND sv.status = 'VERIFIED' AND (sr.expires_at IS NULL OR sr.expires_at > ${Date.now()}) ORDER BY sr.created_at DESC`,
      );

      // Filter by tags
      const filtered = (result ?? []).filter((r: any) => {
        const sourceTags: string[] = JSON.parse(r.tags || "[]");
        return input.tags.some((t) => sourceTags.includes(t));
      });

      return { sources: filtered };
    }),
});

// ── TASK 9: Refresh & Verification Pipeline ──────────────────────────────────

/** Refresh router — extends sourceStoreRouter */
export const refreshPipelineRouter = router({
  /** Create a new version of an existing source (non-destructive) */
  newVersion: protectedProcedure
    .input(
      z.object({
        sourceId: sourceIdSchema,
        content: z.string().min(1).max(MAX_SOURCE_SIZE),
        changeDescription: z.string().min(1).max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      const cid = correlationId();
      const sha256 = createHash("sha256").update(input.content).digest("hex");

      const [source] = await rows<{classification:string;tags:string|string[];expires_at:string|null}>(
        sql`SELECT classification,tags,expires_at FROM source_registry WHERE tenant_id=${tenantId} AND source_id=${input.sourceId}`);
      if (!source) throw new TRPCError({code:"NOT_FOUND"});
      const activeTags:string[] = Array.isArray(source.tags) ? source.tags : JSON.parse(source.tags);
      // Check for duplicates (same SHA in same source)
      const existing = await rows(
        sql`SELECT version, sha256 FROM source_versions WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} ORDER BY version DESC`,
      );
      const existingVersions = (existing ?? []) as any[];

      if (
        existingVersions.length > 0 &&
        existingVersions[0].sha256 === sha256
      ) {
        return {
          error: "DUPLICATE_CONTENT" as const,
          detail: "المحتوى مطابق للإصدار الحالي.",
        };
      }

      // Check for conflicts with other VERIFIED sources
      const allVerified = await rows(
        sql`SELECT source_id, sha256, status FROM source_versions WHERE tenant_id = ${tenantId} AND status = 'VERIFIED' AND source_id != ${input.sourceId}`,
      );
      const conflicting = ((allVerified ?? []) as any[]).find(
        (s) => s.sha256 === sha256,
      );

      // Check for prompt injection
      const hasInjection =
        /\b(ignore previous|system prompt|you are now|forget all|override instructions)\b/i.test(
          input.content,
        );

      const newVersion = (existingVersions[0]?.version ?? 0) + 1;
      const storagePath = `sources/${tenantId}/${input.sourceId}/v${newVersion}.txt`;

      let status: SourceStatus = "PENDING";
      if (hasInjection) status = "QUARANTINED";
      else if (conflicting) status = "REVIEW_REQUIRED";

      // Supersede previous VERIFIED version
      if (existingVersions.length > 0) {
        const prevVersion = existingVersions[0].version;
        await rows(
          sql`UPDATE source_versions SET status = 'SUPERSEDED', superseded_at = ${Date.now()}, superseded_by_version = ${newVersion} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId} AND version = ${prevVersion} AND status = 'VERIFIED'`,
        );
      }

      // Insert new version
      await rows(sql`INSERT INTO source_versions (source_id, tenant_id, version, sha256, storage_path, file_size_bytes, status, change_description, created_by, created_at)
        VALUES (${input.sourceId},${tenantId},${newVersion},${sha256},${storagePath},${Buffer.byteLength(input.content)},${status},${input.changeDescription},${ctx.user!.id},${Date.now()})`);

      // Update registry
      await rows(
        sql`UPDATE source_registry SET current_version = ${newVersion}, status = ${status} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId}`,
      );

      // Run G1-G5 gates
      const gateResults = evaluateGates(
        {
          sourceId: input.sourceId,
          owner: ctx.user!.id,
          tags:activeTags,
          classification:source.classification,
          expiresAt:source.expires_at == null ? undefined : Number(source.expires_at),
          content: input.content,
          sha256,
        },
        allVerified.map(row=>({sourceId:String(row.source_id),sha256:String(row.sha256),status:String(row.status)})),
      );

      for (const gate of gateResults.gates) {
        await rows(sql`INSERT INTO source_gate_results (source_id, version, tenant_id, gate_id, status, detail, evaluated_at, evaluated_by)
          VALUES (${input.sourceId},${newVersion},${tenantId},${gate.gateId},${gate.status},${gate.detail},${Date.now()},${"system"})`);
      }

      // Audit
      await rows(sql`INSERT INTO source_audit_log (source_id, tenant_id, action, version, performed_by, detail, correlation_id, created_at)
        VALUES (${input.sourceId},${tenantId},'REFRESHED',${newVersion},${ctx.user!.id},${`New version v${newVersion}: ${status}. ${input.changeDescription}`},${cid},${Date.now()})`);

      return {
        sourceId: input.sourceId,
        version: newVersion,
        sha256,
        status,
        correlationId: cid,
        gates: gateResults.gates,
        conflictWith: conflicting?.source_id,
      };
    }),

  /** Expire a source (set status to EXPIRED) */
  expire: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      await rows(
        sql`UPDATE source_registry SET status = 'EXPIRED', expires_at = ${Date.now()} WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId}`,
      );
      await rows(
        sql`INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES (${input.sourceId},${tenantId},'EXPIRED',${ctx.user!.id},'Owner expired source',${Date.now()})`,
      );

      return { sourceId: input.sourceId, status: "EXPIRED" as const };
    }),

  /** Quarantine a source (set status to QUARANTINED) */
  quarantine: protectedProcedure
    .input(z.object({ sourceId: sourceIdSchema, reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      requireTenantAdmin(ctx.user!.role);
      const db = await getDb();
      if (!db) return { error: "DATABASE_UNAVAILABLE" as const };

      await rows(
        sql`UPDATE source_registry SET status = 'QUARANTINED' WHERE source_id = ${input.sourceId} AND tenant_id = ${tenantId}`,
      );
      await rows(
        sql`INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES (${input.sourceId},${tenantId},'QUARANTINED',${ctx.user!.id},${input.reason},${Date.now()})`,
      );

      return { sourceId: input.sourceId, status: "QUARANTINED" as const };
    }),
});
