import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { User } from '../../drizzle/schema';
import { coldChainProfileContract, deliveryEvidenceContract, groceryPaymentContract, logisticsContract, tripEventContract } from '../ingestion/contracts';

const DB_URL = process.env.DATABASE_URL ?? '';
const d = DB_URL.startsWith('postgres') ? describe : describe.skip;
const tenantId = `ingestion-complete-${Date.now().toString(36)}`;
const batchIds: string[] = [];
let db: Awaited<ReturnType<typeof import('../db').getDb>>;

function ctx() {
  return { user: { id: 75_001, openId: 'ingestion-complete-owner', role: 'admin', tenantId, status: 'active' } as unknown as User };
}

async function runBatch(sectorCode: 'GROCERY' | 'LOGISTICS', sourceId: string, rules: readonly { entityType: string; sourceField: string; targetField: string; transformCode?: 'IDENTITY' | 'TRIM' | 'UPPERCASE' | 'LOWERCASE' | 'NUMBER'; isRequired?: boolean }[], records: { recordOrdinal: number; externalId: string; entityType: string; rawPayload: Record<string, unknown> }[]) {
  const { ingestionCoreRouter } = await import('./ingestionCore');
  const caller = ingestionCoreRouter.createCaller(ctx() as never);
  const batch = await caller.startBatch({ sectorCode, sourceId, expectedRecordCount: records.length });
  batchIds.push(batch.batchId);
  await caller.configureMapping({ sectorCode, rules: [...rules] });
  await caller.stageRecords({ batchId: batch.batchId, records });
  const dryRun = await caller.dryRun({ batchId: batch.batchId });
  expect(dryRun.report).toMatchObject({ staged: records.length, valid: records.length, needsMapping: 0, quarantined: 0, readyForHumanApproval: true });
  const applied = await caller.applyBatch({ batchId: batch.batchId, humanApprovalReference: `SYNTHETIC-COMPLETE-${sectorCode}` });
  expect(applied).toMatchObject({ status: 'ACCEPTED', written: records.length });
  const reconciliation = await caller.reconcile({ batchId: batch.batchId });
  expect(reconciliation.status).toBe('PASS');
  const rollback = await caller.rollbackBatch({ batchId: batch.batchId, reason: `اختبار اكتمال ${sectorCode}` });
  expect(rollback).toMatchObject({ status: 'ROLLED_BACK', rolledBackRecords: records.length });
}

d('ingestion core — sector completeness entities', () => {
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
  }, 60_000);

  it('accepts and rolls back a grocery payment through the shared core', async () => {
    await runBatch('GROCERY', 'synthetic://completeness/payment', groceryPaymentContract.mappingRules, [{
      recordOrdinal: 1, externalId: 'PAY-SYN-001', entityType: 'PAYMENT',
      rawPayload: { externalId: 'PAY-SYN-001', amount: 50.25, paymentMethod: 'card', paymentStatus: 'paid', paidAt: 1_785_000_000_000 },
    }]);
  }, 60_000);

  it('accepts and rolls back shipment, event, cold-chain and delivery evidence in one tenant-scoped logistics batch', async () => {
    const rules = [...logisticsContract.mappingRules, ...tripEventContract.mappingRules, ...coldChainProfileContract.mappingRules, ...deliveryEvidenceContract.mappingRules];
    await runBatch('LOGISTICS', 'synthetic://completeness/logistics', rules, [
      { recordOrdinal: 1, externalId: 'SHIP-SYN-001', entityType: 'SHIPMENT', rawPayload: { trackingNumber: `COMPLETE-${Date.now().toString(36)}`, originCity: 'الرياض', destinationCity: 'جدة', weight: 100, value: 5000, piecesCount: 2 } },
      { recordOrdinal: 2, externalId: 'EVENT-SYN-001', entityType: 'TRIP_EVENT', rawPayload: { eventType: 'DEPARTED', occurredAt: 1_785_000_000_000, eventCode: 'DEP-01' } },
      { recordOrdinal: 3, externalId: 'COLD-SYN-001', entityType: 'COLD_CHAIN_PROFILE', rawPayload: { shipmentId: 1, minTemperatureC: -18, maxTemperatureC: -10, sensorReference: 'SENSOR-SYN-001' } },
      { recordOrdinal: 4, externalId: 'POD-SYN-001', entityType: 'DELIVERY_EVIDENCE', rawPayload: { shipmentId: 1, evidenceType: 'PHOTO', evidenceReference: `POD-${Date.now().toString(36)}`, capturedAt: 1_785_000_000_000 } },
    ]);
  }, 60_000);
});
