import { createHash } from 'node:crypto';

export const warehouseTasks = Object.freeze({
  inventory: ['item_master', 'units', 'opening_stock', 'pricing', 'movements', 'stocktake'],
  trading: ['suppliers', 'customers', 'opening_balances', 'purchase_receipts', 'sales'],
  accounting: ['chart_of_accounts', 'invoice_status', 'zatca_readiness'],
  operations: ['server', 'devices', 'network', 'support_tickets', 'training', 'offline_backup', 'maintenance'],
});
const fields = ['tenantId', 'observedAt', 'connection', 'skuCount', 'acceptedInvoices', 'rejectedInvoices', 'pendingInvoices', 'openSupportTickets', 'backup', 'training', 'maintenance'];
const counts = ['skuCount', 'acceptedInvoices', 'rejectedInvoices', 'pendingInvoices', 'openSupportTickets'];
const states = ['backup', 'training', 'maintenance'];
const validScope = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value) && value !== 'default';

// The caller must derive the scope from verified tenant authorization, not request input.
export function prepareWarehouseSummary(verifiedTenantId, input) {
  if (!validScope(verifiedTenantId) || input?.tenantId !== verifiedTenantId) throw new Error('TENANT_SCOPE_REQUIRED');
  if (!input || Object.getPrototypeOf(input) !== Object.prototype || Object.keys(input).length !== fields.length || fields.some(k => !Object.hasOwn(input, k))) throw new Error('SUMMARY_FIELDS_INVALID');
  if (typeof input.observedAt !== 'string' || !Number.isFinite(Date.parse(input.observedAt)) || new Date(input.observedAt).toISOString() !== input.observedAt) throw new Error('OBSERVED_AT_INVALID');
  if (!['ONLINE', 'OFFLINE', 'UNKNOWN'].includes(input.connection)) throw new Error('CONNECTION_INVALID');
  if (counts.some(k => input[k] !== null && (!Number.isSafeInteger(input[k]) || input[k] < 0))) throw new Error('COUNT_INVALID');
  if (states.some(k => !['VERIFIED', 'DUE', 'UNKNOWN'].includes(input[k]))) throw new Error('STATUS_INVALID');
  const payload = Object.freeze(Object.fromEntries(fields.map(k => [k, input[k]])));
  const idempotencyKey = createHash('sha256').update(JSON.stringify(['warehouse.summary.v1', payload])).digest('hex');
  return Object.freeze({ eventType: 'warehouse.summary.v1', tenantId: verifiedTenantId, idempotencyKey, payload, writeBack: false });
}

function runLane(name, work, timeoutMs, context = {}) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => {
      resolve({ lane: name, state: 'DEFERRED', reason: 'DEADLINE_EXCEEDED', retryRequired: true });
      controller.abort();
    }, timeoutMs);
  });
  const operation = Promise.resolve().then(() => work({ ...context, signal: controller.signal })).then(
    value => ({ lane: name, ...value }),
    () => ({ lane: name, state: 'DEFERRED', reason: 'LANE_UNAVAILABLE', retryRequired: true }),
  );
  return Promise.race([operation, deadline]).finally(() => clearTimeout(timer));
}

// Both promises start independently. No financial writes or provider calls here.
// Workers must honor AbortSignal and use bounded, read-only asynchronous I/O.
export function startConcurrentService({ platform, warehouse, verifiedWarehouseTenantId, platformTimeoutMs = 5000, warehouseTimeoutMs = 5000 }) {
  for (const value of [platformTimeoutMs, warehouseTimeoutMs]) {
    if (!Number.isInteger(value) || value < 1 || value > 60000) throw new Error('INVALID_TIMEOUT');
  }
  const platformResult = runLane('PLATFORM', async context => {
    await platform(context);
    return { state: 'COMPLETED', retryRequired: false };
  }, platformTimeoutMs);
  const warehouseResult = runLane('WAREHOUSE', async context => {
    if (!validScope(verifiedWarehouseTenantId)) return { state: 'DEFERRED', reason: 'TENANT_SCOPE_REQUIRED', retryRequired: true };
    const summary = prepareWarehouseSummary(verifiedWarehouseTenantId, await warehouse(context));
    const offline = summary.payload.connection !== 'ONLINE';
    return { state: offline ? 'DEFERRED' : 'SUMMARY_PREPARED', reason: offline ? 'CONNECTION_UNVERIFIED' : undefined, retryRequired: offline, summary, persisted: false };
  }, warehouseTimeoutMs, { tenantId: verifiedWarehouseTenantId });
  return { platform: platformResult, warehouse: warehouseResult, completion: Promise.all([platformResult, warehouseResult]) };
}
