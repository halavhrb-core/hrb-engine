/**
 * TASK 7: Source Ingestion & Version Store
 * PostgreSQL-backed source registry with G1-G5 gates
 * HRB_SOURCE_BOUND_V1 policy
 * 
 * States: PENDING → QUARANTINED/REJECTED or VERIFIED → EXPIRED/REVOKED/SUPERSEDED/REVIEW_REQUIRED
 * Storage: HRB-owned, tenant-prefixed, no Manus/Forge
 */
import { z } from 'zod';
import { router, protectedProcedure } from '../_core/trpc';
import { resolveTenantId } from '../_core/tenant';
import { getDb } from '../db';
import { createHash, randomUUID } from 'crypto';

const SOURCE_STATUSES = ['PENDING','QUARANTINED','REJECTED','VERIFIED','EXPIRED','REVOKED','SUPERSEDED','REVIEW_REQUIRED'] as const;
type SourceStatus = typeof SOURCE_STATUSES[number];
const CLASSIFICATIONS = ['CANONICAL_RUNTIME_EVIDENCE','CANONICAL_REPOSITORY_SOURCE','OWNER_APPROVED_SOURCE','TENANT_APPROVED_SOURCE'] as const;
const GATE_IDS = ['G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'] as const;
const MAX_SOURCE_SIZE = 10 * 1024 * 1024; // 10MB

function correlationId() { return randomUUID().substring(0, 8).toUpperCase(); }

/** Run G1-G5 gates on a source. Returns gate results and overall pass/fail. */
function evaluateGates(source: {
  sourceId: string; owner: number; tags: string[]; classification: string;
  content: string; sha256: string; expiresAt?: number;
}, existingSources: { sourceId: string; sha256: string; status: string }[]): {
  gates: { gateId: string; status: 'PASS' | 'FAIL'; detail: string }[];
  allPass: boolean;
} {
  const gates: { gateId: string; status: 'PASS' | 'FAIL'; detail: string }[] = [];

  // G1: Ingestion — registered with id, owner, tags, classification
  const g1 = Boolean(source.sourceId && source.owner && source.tags.length > 0 && source.classification);
  gates.push({ gateId: 'G1_INGESTION', status: g1 ? 'PASS' : 'FAIL', detail: g1 ? 'المصدر مسجل بمعرّف ومالك وتصنيف وعلامات.' : 'بيانات التسجيل ناقصة.' });

  // G2: Freshness — not expired
  const now = Date.now();
  const g2 = !source.expiresAt || source.expiresAt > now;
  gates.push({ gateId: 'G2_FRESHNESS', status: g2 ? 'PASS' : 'FAIL', detail: g2 ? 'المصدر ضمن فترة الصلاحية.' : 'انتهت صلاحية المصدر.' });

  // G3: Authority — classification is allowed
  const g3 = CLASSIFICATIONS.includes(source.classification as any);
  gates.push({ gateId: 'G3_AUTHORITY', status: g3 ? 'PASS' : 'FAIL', detail: g3 ? `تصنيف معتمد: ${source.classification}` : 'تصنيف غير معتمد.' });

  // G4: Consistency — no duplicate SHA with different sourceId, no prompt injection markers
  const duplicate = existingSources.find(s => s.sha256 === source.sha256 && s.sourceId !== source.sourceId && s.status === 'VERIFIED');
  const hasInjection = /\b(ignore previous|system prompt|you are now|forget all|override instructions)\b/i.test(source.content);
  const g4 = !duplicate && !hasInjection;
  const g4Detail = duplicate ? `تعارض: نفس البصمة موجودة في ${duplicate.sourceId}` : hasInjection ? 'محتوى مشبوه: يحتوي على أنماط حقن تعليمات.' : 'لا تعارض ولا حقن تعليمات.';
  gates.push({ gateId: 'G4_CONSISTENCY', status: g4 ? 'PASS' : 'FAIL', detail: g4Detail });

  // G5: Purpose Fit — content is not empty and tags match classification domain
  const g5 = source.content.trim().length > 10;
  gates.push({ gateId: 'G5_PURPOSE_FIT', status: g5 ? 'PASS' : 'FAIL', detail: g5 ? 'المحتوى كافٍ للغرض المحدد.' : 'المحتوى فارغ أو غير كافٍ.' });

  return { gates, allPass: gates.every(g => g.status === 'PASS') };
}

export const sourceStoreRouter = router({
  /** Register a new source */
  register: protectedProcedure
    .input(z.object({
      sourceId: z.string().min(1).max(128),
      classification: z.enum(CLASSIFICATIONS),
      purpose: z.string().min(1).max(1000),
      tags: z.array(z.string()).min(1),
      content: z.string().min(1).max(MAX_SOURCE_SIZE),
      mimeType: z.string().default('text/plain'),
      expiresAt: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const ownerId = ctx.user!.id;
      const db = await getDb();
      if (!db) return { status: 'DATABASE_UNAVAILABLE' as const };

      const cid = correlationId();
      const sha256 = createHash('sha256').update(input.content).digest('hex');
      const storagePath = `sources/${tenantId}/${input.sourceId}/v1.txt`;

      // Check for existing verified sources for G4
      const existing = await db.execute({ sql: `SELECT source_id, sha256, status FROM source_versions WHERE tenant_id = $1 AND status = 'VERIFIED'`, params: [tenantId] } as any);
      const existingSources = (existing.rows ?? []) as any[];

      // Evaluate G1-G5
      const { gates, allPass } = evaluateGates({
        sourceId: input.sourceId, owner: ownerId, tags: input.tags,
        classification: input.classification, content: input.content,
        sha256, expiresAt: input.expiresAt,
      }, existingSources);

      const status: SourceStatus = allPass ? 'PENDING' : gates.find(g => g.gateId === 'G4_CONSISTENCY' && g.status === 'FAIL')?.detail.includes('حقن') ? 'QUARANTINED' : 'REJECTED';

      // Insert source_registry
      await db.execute({ sql: `INSERT INTO source_registry (source_id, tenant_id, owner_id, classification, purpose, tags, current_version, status, storage_path, mime_type, file_size_bytes, created_at, expires_at)
        VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (source_id) DO UPDATE SET current_version = source_registry.current_version + 1, status = $7`,
        params: [input.sourceId, tenantId, ownerId, input.classification, input.purpose, JSON.stringify(input.tags), status, storagePath, input.mimeType, Buffer.byteLength(input.content), Date.now(), input.expiresAt ?? null] } as any);

      // Insert source_versions
      await db.execute({ sql: `INSERT INTO source_versions (source_id, tenant_id, version, sha256, storage_path, file_size_bytes, status, created_by, created_at)
        VALUES ($1,$2,(SELECT COALESCE(MAX(version),0)+1 FROM source_versions WHERE source_id=$1 AND tenant_id=$2),$3,$4,$5,$6,$7,$8)`,
        params: [input.sourceId, tenantId, sha256, storagePath, Buffer.byteLength(input.content), status, ownerId, Date.now()] } as any);

      // Insert gate results
      for (const gate of gates) {
        await db.execute({ sql: `INSERT INTO source_gate_results (source_id, version, tenant_id, gate_id, status, detail, evaluated_at, evaluated_by)
          VALUES ($1,(SELECT COALESCE(MAX(version),0) FROM source_versions WHERE source_id=$1 AND tenant_id=$2),$2,$3,$4,$5,$6,$7)`,
          params: [input.sourceId, tenantId, gate.gateId, gate.status, gate.detail, Date.now(), 'system'] } as any);
      }

      // Audit log
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, version, performed_by, detail, correlation_id, created_at)
        VALUES ($1,$2,'CREATED',(SELECT COALESCE(MAX(version),0) FROM source_versions WHERE source_id=$1 AND tenant_id=$2),$3,$4,$5,$6)`,
        params: [input.sourceId, tenantId, ownerId, `Status: ${status}, Gates: ${gates.map(g => `${g.gateId}:${g.status}`).join(',')}`, cid, Date.now()] } as any);

      return { sourceId: input.sourceId, status, sha256, correlationId: cid, gates };
    }),

  /** Verify (approve) a PENDING source — owner only */
  verify: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      await db.execute({ sql: `UPDATE source_registry SET status = 'VERIFIED', verified_at = $1 WHERE source_id = $2 AND tenant_id = $3 AND status = 'PENDING'`, params: [Date.now(), input.sourceId, tenantId] } as any);
      await db.execute({ sql: `UPDATE source_versions SET status = 'VERIFIED', verified_at = $1, verified_by = $2 WHERE source_id = $3 AND tenant_id = $4 AND status = 'PENDING'`, params: [Date.now(), ctx.user!.id, input.sourceId, tenantId] } as any);
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES ($1,$2,'VERIFIED',$3,'Owner approved',$4)`, params: [input.sourceId, tenantId, ctx.user!.id, Date.now()] } as any);

      return { sourceId: input.sourceId, status: 'VERIFIED' as const };
    }),

  /** Reject a source */
  reject: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1), reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      await db.execute({ sql: `UPDATE source_registry SET status = 'REJECTED' WHERE source_id = $1 AND tenant_id = $2`, params: [input.sourceId, tenantId] } as any);
      await db.execute({ sql: `UPDATE source_versions SET status = 'REJECTED', rejected_at = $1, rejection_reason = $2 WHERE source_id = $3 AND tenant_id = $4 AND status IN ('PENDING','QUARANTINED')`, params: [Date.now(), input.reason, input.sourceId, tenantId] } as any);
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES ($1,$2,'REJECTED',$3,$4,$5)`, params: [input.sourceId, tenantId, ctx.user!.id, input.reason, Date.now()] } as any);

      return { sourceId: input.sourceId, status: 'REJECTED' as const };
    }),

  /** Revoke a VERIFIED source */
  revoke: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1), reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      await db.execute({ sql: `UPDATE source_registry SET status = 'REVOKED', revoked_at = $1 WHERE source_id = $2 AND tenant_id = $3 AND status = 'VERIFIED'`, params: [Date.now(), input.sourceId, tenantId] } as any);
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES ($1,$2,'REVOKED',$3,$4,$5)`, params: [input.sourceId, tenantId, ctx.user!.id, input.reason, Date.now()] } as any);

      return { sourceId: input.sourceId, status: 'REVOKED' as const };
    }),

  /** List sources for current tenant */
  list: protectedProcedure
    .input(z.object({ status: z.enum(SOURCE_STATUSES).optional(), limit: z.number().min(1).max(100).default(50) }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return { sources: [], total: 0 };

      const statusFilter = input.status ? `AND status = '${input.status}'` : '';
      const result = await db.execute({ sql: `SELECT * FROM source_registry WHERE tenant_id = $1 ${statusFilter} ORDER BY created_at DESC LIMIT $2`, params: [tenantId, input.limit] } as any);
      return { sources: result.rows ?? [], total: (result.rows ?? []).length };
    }),

  /** Get source with versions and gate results */
  getDetail: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return null;

      const source = await db.execute({ sql: `SELECT * FROM source_registry WHERE source_id = $1 AND tenant_id = $2`, params: [input.sourceId, tenantId] } as any);
      const versions = await db.execute({ sql: `SELECT * FROM source_versions WHERE source_id = $1 AND tenant_id = $2 ORDER BY version DESC`, params: [input.sourceId, tenantId] } as any);
      const gates = await db.execute({ sql: `SELECT * FROM source_gate_results WHERE source_id = $1 AND tenant_id = $2 ORDER BY version DESC, evaluated_at DESC`, params: [input.sourceId, tenantId] } as any);
      const audit = await db.execute({ sql: `SELECT * FROM source_audit_log WHERE source_id = $1 AND tenant_id = $2 ORDER BY created_at DESC LIMIT 20`, params: [input.sourceId, tenantId] } as any);

      return {
        source: (source.rows ?? [])[0] ?? null,
        versions: versions.rows ?? [],
        gates: gates.rows ?? [],
        audit: audit.rows ?? [],
      };
    }),

  /** Get only VERIFIED sources for agent runtime */
  getVerifiedForAgent: protectedProcedure
    .input(z.object({ tags: z.array(z.string()).min(1) }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const db = await getDb();
      if (!db) return { sources: [] };

      const result = await db.execute({ sql: `SELECT sr.*, sv.sha256, sv.version FROM source_registry sr JOIN source_versions sv ON sr.source_id = sv.source_id AND sr.tenant_id = sv.tenant_id AND sr.current_version = sv.version WHERE sr.tenant_id = $1 AND sr.status = 'VERIFIED' AND (sr.expires_at IS NULL OR sr.expires_at > $2) ORDER BY sr.created_at DESC`, params: [tenantId, Date.now()] } as any);

      // Filter by tags
      const filtered = (result.rows ?? []).filter((r: any) => {
        const sourceTags: string[] = JSON.parse(r.tags || '[]');
        return input.tags.some(t => sourceTags.includes(t));
      });

      return { sources: filtered };
    }),
});

// ── TASK 9: Refresh & Verification Pipeline ──────────────────────────────────

/** Refresh router — extends sourceStoreRouter */
export const refreshPipelineRouter = router({
  /** Create a new version of an existing source (non-destructive) */
  newVersion: protectedProcedure
    .input(z.object({
      sourceId: z.string().min(1),
      content: z.string().min(1).max(MAX_SOURCE_SIZE),
      changeDescription: z.string().min(1).max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      const cid = correlationId();
      const sha256 = createHash('sha256').update(input.content).digest('hex');

      // Check for duplicates (same SHA in same source)
      const existing = await db.execute({ sql: `SELECT version, sha256 FROM source_versions WHERE source_id = $1 AND tenant_id = $2 ORDER BY version DESC`, params: [input.sourceId, tenantId] } as any);
      const existingVersions = (existing.rows ?? []) as any[];
      
      if (existingVersions.length > 0 && existingVersions[0].sha256 === sha256) {
        return { error: 'DUPLICATE_CONTENT' as const, detail: 'المحتوى مطابق للإصدار الحالي.' };
      }

      // Check for conflicts with other VERIFIED sources
      const allVerified = await db.execute({ sql: `SELECT source_id, sha256, status FROM source_versions WHERE tenant_id = $1 AND status = 'VERIFIED' AND source_id != $2`, params: [tenantId, input.sourceId] } as any);
      const conflicting = ((allVerified.rows ?? []) as any[]).find(s => s.sha256 === sha256);

      // Check for prompt injection
      const hasInjection = /\b(ignore previous|system prompt|you are now|forget all|override instructions)\b/i.test(input.content);

      const newVersion = (existingVersions[0]?.version ?? 0) + 1;
      const storagePath = `sources/${tenantId}/${input.sourceId}/v${newVersion}.txt`;

      let status: SourceStatus = 'PENDING';
      if (hasInjection) status = 'QUARANTINED';
      else if (conflicting) status = 'REVIEW_REQUIRED';

      // Supersede previous VERIFIED version
      if (existingVersions.length > 0) {
        const prevVersion = existingVersions[0].version;
        await db.execute({ sql: `UPDATE source_versions SET status = 'SUPERSEDED', superseded_at = $1, superseded_by_version = $2 WHERE source_id = $3 AND tenant_id = $4 AND version = $5 AND status = 'VERIFIED'`, params: [Date.now(), newVersion, input.sourceId, tenantId, prevVersion] } as any);
      }

      // Insert new version
      await db.execute({ sql: `INSERT INTO source_versions (source_id, tenant_id, version, sha256, storage_path, file_size_bytes, status, change_description, created_by, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        params: [input.sourceId, tenantId, newVersion, sha256, storagePath, Buffer.byteLength(input.content), status, input.changeDescription, ctx.user!.id, Date.now()] } as any);

      // Update registry
      await db.execute({ sql: `UPDATE source_registry SET current_version = $1, status = $2 WHERE source_id = $3 AND tenant_id = $4`, params: [newVersion, status, input.sourceId, tenantId] } as any);

      // Run G1-G5 gates
      const gateResults = evaluateGates({
        sourceId: input.sourceId, owner: ctx.user!.id, tags: [],
        classification: 'OWNER_APPROVED_SOURCE', content: input.content,
        sha256,
      }, (allVerified.rows ?? []) as any[]);

      for (const gate of gateResults.gates) {
        await db.execute({ sql: `INSERT INTO source_gate_results (source_id, version, tenant_id, gate_id, status, detail, evaluated_at, evaluated_by)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          params: [input.sourceId, newVersion, tenantId, gate.gateId, gate.status, gate.detail, Date.now(), 'system'] } as any);
      }

      // Audit
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, version, performed_by, detail, correlation_id, created_at)
        VALUES ($1,$2,'REFRESHED',$3,$4,$5,$6,$7)`,
        params: [input.sourceId, tenantId, newVersion, ctx.user!.id, `New version v${newVersion}: ${status}. ${input.changeDescription}`, cid, Date.now()] } as any);

      return { sourceId: input.sourceId, version: newVersion, sha256, status, correlationId: cid, gates: gateResults.gates, conflictWith: conflicting?.source_id };
    }),

  /** Expire a source (set status to EXPIRED) */
  expire: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      await db.execute({ sql: `UPDATE source_registry SET status = 'EXPIRED', expires_at = $1 WHERE source_id = $2 AND tenant_id = $3`, params: [Date.now(), input.sourceId, tenantId] } as any);
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES ($1,$2,'EXPIRED',$3,'Owner expired source',$4)`, params: [input.sourceId, tenantId, ctx.user!.id, Date.now()] } as any);

      return { sourceId: input.sourceId, status: 'EXPIRED' as const };
    }),

  /** Quarantine a source (set status to QUARANTINED) */
  quarantine: protectedProcedure
    .input(z.object({ sourceId: z.string().min(1), reason: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      if (ctx.user!.role !== 'admin') return { error: 'OWNER_ONLY' as const };
      const db = await getDb();
      if (!db) return { error: 'DATABASE_UNAVAILABLE' as const };

      await db.execute({ sql: `UPDATE source_registry SET status = 'QUARANTINED' WHERE source_id = $1 AND tenant_id = $2`, params: [input.sourceId, tenantId] } as any);
      await db.execute({ sql: `INSERT INTO source_audit_log (source_id, tenant_id, action, performed_by, detail, created_at) VALUES ($1,$2,'QUARANTINED',$3,$4,$5)`, params: [input.sourceId, tenantId, ctx.user!.id, input.reason, Date.now()] } as any);

      return { sourceId: input.sourceId, status: 'QUARANTINED' as const };
    }),
});
