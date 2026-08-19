import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { User } from '../../drizzle/schema';
import { groceryContract, logisticsContract, sparePartsContract, type SectorDataContract } from '../ingestion/contracts';

const DB_URL = process.env.DATABASE_URL ?? '';
const d = DB_URL.startsWith('postgres') ? describe : describe.skip;
const tenantId = 'ingestion-contracts-tenant';
const batchIds: string[] = [];
let db: Awaited<ReturnType<typeof import('../db').getDb>>;

function callerContext() {
  return {
    user: { id: 73_001, openId: 'ingestion-contracts-owner', role: 'admin', tenantId, status: 'active' } as unknown as User,
  };
}

function recordFor(contract: SectorDataContract, ordinal: number) {
  const suffix = `${Date.now().toString(36)}-${ordinal}`.toUpperCase();
  if (contract.sectorCode === 'SPARE_PARTS') return { externalId: `SP-${suffix}`, entityType: 'SPARE_PART', rawPayload: { sku: `SP-${suffix}`, name: 'قطعة اصطناعية', quantity: 7, costPrice: 10.5, sellPrice: 15.75 } };
  if (contract.sectorCode === 'GROCERY') return { externalId: `GR-${suffix}`, entityType: 'GROCERY_ITEM', rawPayload: { barcode: `628${String(ordinal).padStart(10, '0')}`, name: 'منتج اصطناعي', quantity: 9, unit: 'piece', expiryDate: '2027-12-31', costPrice: 4.25, sellPrice: 6.5 } };
  return { externalId: `LG-${suffix}`, entityType: 'SHIPMENT', rawPayload: { trackingNumber: `INTK-${suffix}`, originCity: 'الرياض', destinationCity: 'جدة', weight: 125.5, value: 5000, piecesCount: 3, cargoType: 'general' } };
}

d('ingestion core — synthetic sector contract E2E', () => {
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

  it('runs every contract through staged acceptance, reconciliation and scoped rollback', async () => {
    const { ingestionCoreRouter } = await import('./ingestionCore');
    const caller = ingestionCoreRouter.createCaller(callerContext() as never);
    const contracts = [sparePartsContract, groceryContract, logisticsContract] as const;
    for (const [index, contract] of contracts.entries()) {
      const record = recordFor(contract, index + 1);
      const batch = await caller.startBatch({ sourceId: `synthetic://${contract.sectorCode.toLowerCase()}`, sectorCode: contract.sectorCode, expectedRecordCount: 1 });
      batchIds.push(batch.batchId);
      await caller.configureMapping({ sectorCode: contract.sectorCode, rules: [...contract.mappingRules] });
      await caller.stageRecords({ batchId: batch.batchId, records: [{ recordOrdinal: 1, ...record, provenance: { fixture: true, contract: contract.sectorCode } }] });
      const dryRun = await caller.dryRun({ batchId: batch.batchId });
      expect(dryRun.report).toMatchObject({ staged: 1, valid: 1, needsMapping: 0, quarantined: 0, readyForHumanApproval: true });
      const applied = await caller.applyBatch({ batchId: batch.batchId, humanApprovalReference: `SYNTHETIC-APPROVAL-${contract.sectorCode}` });
      expect(applied).toMatchObject({ status: 'ACCEPTED', written: 1, acceptedExisting: 0 });
      const reconciled = await caller.reconcile({ batchId: batch.batchId });
      expect(reconciled.status).toBe('PASS');
      expect(reconciled.counts).toMatchObject({ source: 1, target: 1, accepted: 0 });
      const rollback = await caller.rollbackBatch({ batchId: batch.batchId, reason: `عودة اصطناعية ${contract.sectorCode}` });
      expect(rollback).toMatchObject({ status: 'ROLLED_BACK', rolledBackRecords: 1 });
      const writes = await db!.execute(sql`SELECT COUNT(*)::int AS count FROM intake_canonical_writes WHERE tenant_id = ${tenantId} AND batch_id = ${batch.batchId} AND rolled_back_at IS NOT NULL`);
      expect(Number((writes.rows as { count: number }[])[0]?.count)).toBe(1);
    }
  }, 60_000);
});
