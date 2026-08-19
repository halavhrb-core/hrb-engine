import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { User } from '../../drizzle/schema';

const DB_URL = process.env.DATABASE_URL ?? '';
const d = DB_URL.startsWith('postgres') ? describe : describe.skip;
const tenantA = 'ingestion-test-tenant-a';
const tenantB = 'ingestion-test-tenant-b';
let batchA = '';
let batchB = '';
let db: Awaited<ReturnType<typeof import('../db').getDb>>;

function callerFor(tenantId: string) {
  return {
    user: {
      id: tenantId === tenantA ? 72_001 : 72_002,
      openId: `ingestion-test:${tenantId}`,
      role: 'admin',
      tenantId,
      status: 'active',
    } as unknown as User,
  };
}

d('ingestion core — staging, idempotency and tenant isolation', () => {
  beforeAll(async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const a = ingestionCoreRouter.createCaller(callerFor(tenantA) as never);
    const b = ingestionCoreRouter.createCaller(callerFor(tenantB) as never);
    batchA = (await a.startBatch({ sourceId: 'synthetic://spare-parts', sectorCode: 'SPARE_PARTS', expectedRecordCount: 1 })).batchId;
    batchB = (await b.startBatch({ sourceId: 'synthetic://grocery', sectorCode: 'GROCERY', expectedRecordCount: 1 })).batchId;
    const { getDb } = await import('../db');
    db = await getDb();
    if (!db) throw new Error('test database unavailable');
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM intake_mapping_rules WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    for (const [tenantId, batchId] of [[tenantA, batchA], [tenantB, batchB]]) {
      if (!batchId) continue;
      await db.execute(sql`DELETE FROM intake_audit_log WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_canonical_writes WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_reconciliation_runs WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_batches WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
    }
  }, 60_000);

  it('stages a synthetic record once and treats the repeat as idempotent', async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const a = ingestionCoreRouter.createCaller(callerFor(tenantA) as never);
    const record = {
      recordOrdinal: 1,
      externalId: 'SP-0001',
      entityType: 'SPARE_PART',
      rawPayload: { sku: 'SP-0001', name: 'فلتر زيت اختباري', quantity: 12 },
      provenance: { fixture: true, source: 'synthetic' },
    };
    const first = await a.stageRecords({ batchId: batchA, records: [record] });
    const second = await a.stageRecords({ batchId: batchA, records: [record] });
    expect(first.staged).toBe(1);
    expect(first.idempotent).toBe(0);
    expect(second.staged).toBe(0);
    expect(second.idempotent).toBe(1);
    const status = await a.getBatchStatus({ batchId: batchA });
    expect((status.batch as { tenant_id: string }).tenant_id).toBe(tenantA);
    expect(status.recordCounts).toEqual([{ status: 'RAW', count: 1 }]);
  }, 60_000);

  it('rejects a changed payload for the same external record and prevents cross-tenant reads', async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const a = ingestionCoreRouter.createCaller(callerFor(tenantA) as never);
    const b = ingestionCoreRouter.createCaller(callerFor(tenantB) as never);
    await expect(a.stageRecords({
      batchId: batchA,
      records: [{ recordOrdinal: 2, externalId: 'SP-0001', entityType: 'SPARE_PART', rawPayload: { sku: 'SP-0001', name: 'محتوى مختلف' } }],
    })).rejects.toThrow('STAGED_RECORD_CONTENT_CHANGED');
    await expect(b.getBatchStatus({ batchId: batchA })).rejects.toThrow('BATCH_NOT_FOUND');
    const bStatus = await b.getBatchStatus({ batchId: batchB });
    expect((bStatus.batch as { tenant_id: string }).tenant_id).toBe(tenantB);
  }, 60_000);

  it('maps, dry-runs, reconciles and rolls back staging without a canonical write', async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const a = ingestionCoreRouter.createCaller(callerFor(tenantA) as never);
    await a.configureMapping({
      sectorCode: 'SPARE_PARTS',
      rules: [
        { entityType: 'SPARE_PART', sourceField: 'sku', targetField: 'sku', transformCode: 'UPPERCASE', isRequired: true },
        { entityType: 'SPARE_PART', sourceField: 'name', targetField: 'name', transformCode: 'TRIM', isRequired: true },
        { entityType: 'SPARE_PART', sourceField: 'quantity', targetField: 'quantity', transformCode: 'NUMBER', isRequired: true },
      ],
    });
    const dryRun = await a.dryRun({ batchId: batchA });
    expect(dryRun.report).toMatchObject({ staged: 1, valid: 1, needsMapping: 0, quarantined: 0, readyForHumanApproval: true });
    const reconciliation = await a.reconcile({ batchId: batchA });
    expect(reconciliation.status).toBe('PENDING');
    expect(reconciliation.counts).toMatchObject({ source: 1, valid: 1, target: 0 });
    const rollback = await a.rollbackBatch({ batchId: batchA, reason: 'اختبار الرجوع المرحلي الاصطناعي' });
    expect(rollback).toMatchObject({ status: 'ROLLED_BACK', rolledBackRecords: 1, idempotent: false });
    const secondRollback = await a.rollbackBatch({ batchId: batchA, reason: 'إعادة اختبار idempotency' });
    expect(secondRollback).toMatchObject({ status: 'ROLLED_BACK', idempotent: true });
  }, 60_000);
});
