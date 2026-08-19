import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { User } from '../../drizzle/schema';
import { createGrocerySynthetic, createLogisticsSynthetic, createSparePartsSynthetic } from '../ingestion/fixtures';
import { groceryContract, logisticsContract, sparePartsContract, type SectorDataContract } from '../ingestion/contracts';

const DB_URL = process.env.DATABASE_URL ?? '';
const d = DB_URL.startsWith('postgres') ? describe : describe.skip;
const tenantId = `ingestion-volume-${Date.now().toString(36)}`;
const batchIds: string[] = [];
let db: Awaited<ReturnType<typeof import('../db').getDb>>;

function context() {
  return { user: { id: 74_001, openId: 'ingestion-volume-owner', role: 'admin', tenantId, status: 'active' } as unknown as User };
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

async function timed<T>(operation: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const started = performance.now();
  const value = await operation();
  return { value, ms: Math.round((performance.now() - started) * 100) / 100 };
}

const suites: { contract: SectorDataContract; sourceId: string; records: ReturnType<typeof createSparePartsSynthetic>['records'] }[] = [
  { contract: sparePartsContract, sourceId: 'synthetic://volume/spare-parts', records: createSparePartsSynthetic().records },
  { contract: groceryContract, sourceId: 'synthetic://volume/grocery', records: createGrocerySynthetic().records },
  { contract: logisticsContract, sourceId: 'synthetic://volume/logistics', records: createLogisticsSynthetic().records },
];

d('ingestion core — full synthetic cutover and rollback', () => {
  beforeAll(async () => {
    const { getDb } = await import('../db');
    db = await getDb();
    if (!db) throw new Error('test database unavailable');
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const batchId of batchIds) {
      await db.execute(sql`DELETE FROM intake_audit_log WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_canonical_writes WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_reconciliation_runs WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
      await db.execute(sql`DELETE FROM intake_batches WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`);
    }
    await db.execute(sql`DELETE FROM intake_mapping_rules WHERE tenant_id = ${tenantId}`);
  }, 120_000);

  it('handles 25,000 synthetic records through checkpointed staging, human approval, reconciliation and scoped rollback', async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const caller = ingestionCoreRouter.createCaller(context() as never);
    const runStarted = performance.now();
    const metrics: Array<Record<string, number | string>> = [];

    for (const suite of suites) {
      const suiteStarted = performance.now();
      const batch = await caller.startBatch({ sourceId: suite.sourceId, sectorCode: suite.contract.sectorCode, expectedRecordCount: suite.records.length });
      batchIds.push(batch.batchId);
      await caller.configureMapping({ sectorCode: suite.contract.sectorCode, rules: [...suite.contract.mappingRules] });

      const pages = chunks(suite.records, 1_000);
      const staging = await timed(async () => {
        for (const page of pages) await caller.stageRecords({ batchId: batch.batchId, records: page });
      });
      const replay = await caller.stageRecords({ batchId: batch.batchId, records: pages[0]! });
      expect(replay).toMatchObject({ staged: 0, idempotent: pages[0]!.length });

      const staged = await caller.getBatchStatus({ batchId: batch.batchId });
      expect((staged.batch as { staged_record_count: number }).staged_record_count).toBe(suite.records.length);
      expect((staged.batch as { checkpoint: { lastOrdinal: number } }).checkpoint.lastOrdinal).toBe(suite.records.length);

      const dryRunTimed = await timed(() => caller.dryRun({ batchId: batch.batchId }));
      expect(dryRunTimed.value.report).toMatchObject({ staged: suite.records.length, valid: suite.records.length, needsMapping: 0, quarantined: 0, readyForHumanApproval: true });

      const applyTimed = await timed(() => caller.applyBatch({ batchId: batch.batchId, humanApprovalReference: `SYNTHETIC-VOLUME-${suite.contract.sectorCode}` }));
      expect(applyTimed.value).toMatchObject({ status: 'ACCEPTED', written: suite.records.length, acceptedExisting: 0 });

      const reconcileTimed = await timed(() => caller.reconcile({ batchId: batch.batchId }));
      expect(reconcileTimed.value.status).toBe('PASS');
      expect(reconcileTimed.value.counts).toMatchObject({ source: suite.records.length, target: suite.records.length, accepted: 0 });

      const rollbackTimed = await timed(() => caller.rollbackBatch({ batchId: batch.batchId, reason: `اختبار cutover الاصطناعي ${suite.contract.sectorCode}` }));
      expect(rollbackTimed.value).toMatchObject({ status: 'ROLLED_BACK', rolledBackRecords: suite.records.length });
      const canonicalRows = await db!.execute(sql`SELECT COUNT(*)::int AS count FROM intake_canonical_writes WHERE tenant_id = ${tenantId} AND batch_id = ${batch.batchId} AND rolled_back_at IS NOT NULL`);
      expect(Number((canonicalRows.rows as { count: number }[])[0]?.count)).toBe(suite.records.length);

      const totalMs = Math.round((performance.now() - suiteStarted) * 100) / 100;
      const throughput = Math.round((suite.records.length / Math.max(totalMs, 1)) * 1000 * 100) / 100;
      metrics.push({
        sector: suite.contract.sectorCode,
        records: suite.records.length,
        stageMs: staging.ms,
        dryRunMs: dryRunTimed.ms,
        applyMs: applyTimed.ms,
        reconcileMs: reconcileTimed.ms,
        rollbackMs: rollbackTimed.ms,
        totalMs,
        recordsPerSecond: throughput,
      });
      expect(throughput).toBeGreaterThan(0);
    }

    const totalMs = Math.round((performance.now() - runStarted) * 100) / 100;
    const totalRecords = suites.reduce((sum, suite) => sum + suite.records.length, 0);
    const totalThroughput = Math.round((totalRecords / Math.max(totalMs, 1)) * 1000 * 100) / 100;
    const summary = { totalRecords, totalMs, recordsPerSecond: totalThroughput, sectors: metrics };
    console.info(`INGESTION_VOLUME_METRICS_JSON=${JSON.stringify(summary)}`);
  }, 900_000);
});
