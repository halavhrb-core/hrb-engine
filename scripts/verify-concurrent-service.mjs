import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startConcurrentService, prepareWarehouseSummary, warehouseTasks } from '../server/platform/concurrentService.mjs';

const tenantId = 'synthetic-warehouse';
const snapshot = () => ({ tenantId, observedAt: '2026-12-06T17:00:00.000Z', connection: 'ONLINE', skuCount: null, acceptedInvoices: null, rejectedInvoices: null, pendingInvoices: null, openSupportTickets: null, backup: 'UNKNOWN', training: 'UNKNOWN', maintenance: 'UNKNOWN' });
const start = overrides => startConcurrentService({ platform: async () => {}, warehouse: async () => snapshot(), verifiedWarehouseTenantId: tenantId, ...overrides });

test('platform completes before a blocked warehouse and warehouse deadline is isolated', async () => {
  let warehouseStarted = false;
  const run = start({ warehouse: ({signal}) => new Promise(resolve => { warehouseStarted = true; signal.addEventListener('abort', () => resolve(snapshot()), { once: true }); }), warehouseTimeoutMs: 30 });
  assert.equal((await run.platform).state, 'COMPLETED');
  assert.equal(warehouseStarted, true);
  assert.equal((await run.warehouse).reason, 'DEADLINE_EXCEEDED');
});
test('warehouse completes independently when platform fails', async () => {
  const run = start({ platform: async () => { throw Error('failure'); } });
  assert.equal((await run.platform).state, 'DEFERRED');
  assert.equal((await run.warehouse).state, 'SUMMARY_PREPARED');
});
test('missing verified tenant fails closed without blocking platform', async () => {
  let called = false;
  const run = start({ verifiedWarehouseTenantId: undefined, warehouse: async () => { called = true; return snapshot(); } });
  assert.equal((await run.platform).state, 'COMPLETED');
  assert.equal((await run.warehouse).reason, 'TENANT_SCOPE_REQUIRED');
  assert.equal(called, false);
});
test('cross-tenant and extra fields rejected', () => {
  assert.throws(() => prepareWarehouseSummary('other-tenant', snapshot()), /TENANT_SCOPE_REQUIRED/);
  assert.throws(() => prepareWarehouseSummary(tenantId, { ...snapshot(), customerName: 'synthetic' }), /SUMMARY_FIELDS_INVALID/);
});
test('unknown metrics stay null and negative counts are rejected', () => {
  assert.equal(prepareWarehouseSummary(tenantId, snapshot()).payload.skuCount, null);
  assert.throws(() => prepareWarehouseSummary(tenantId, { ...snapshot(), skuCount: -1 }), /COUNT_INVALID/);
});
test('retry key is stable, tenant scoped, and writeback is disabled', () => {
  const first = prepareWarehouseSummary(tenantId, snapshot());
  const second = prepareWarehouseSummary(tenantId, Object.fromEntries(Object.entries(snapshot()).reverse()));
  assert.equal(first.idempotencyKey, second.idempotencyKey);
  assert.notEqual(first.idempotencyKey, prepareWarehouseSummary('other', { ...snapshot(), tenantId: 'other' }).idempotencyKey);
  assert.equal(first.writeBack, false);
});
test('offline result remains pending and is not falsely marked persisted', async () => {
  const run = start({ warehouse: async () => ({ ...snapshot(), connection: 'OFFLINE' }) });
  const result = await run.warehouse;
  assert.equal(result.state, 'DEFERRED');
  assert.equal(result.retryRequired, true);
  assert.equal(result.persisted, false);
  assert.equal((await run.platform).state, 'COMPLETED');
});
test('four warehouse workstreams are defined', () => assert.deepEqual(Object.keys(warehouseTasks), ['inventory', 'trading', 'accounting', 'operations']));
