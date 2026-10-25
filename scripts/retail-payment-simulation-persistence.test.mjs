import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../drizzle/0073_retail_payment_simulation.sql", import.meta.url), "utf8");
const store = await readFile(new URL("../server/services/retailPaymentSimulationStore.ts", import.meta.url), "utf8");
const router = await readFile(new URL("../server/routers/retailPaymentSimulation.ts", import.meta.url), "utf8");
const state = await readFile(new URL("../shared/retail-payment-simulation.ts", import.meta.url), "utf8");
const integration = await readFile(new URL("../server/services/retailPaymentSimulationStore.integration.test.ts", import.meta.url), "utf8");

test("migration separates attempt, callback event and receipt identities", () => {
  assert.match(migration, /payment_attempt_id uuid PRIMARY KEY/);
  assert.match(migration, /callback_key varchar\(128\) NOT NULL/);
  assert.match(migration, /receipt_id uuid PRIMARY KEY/);
  assert.match(migration, /order_id varchar\(128\) NOT NULL/);
  assert.match(migration, /terminal_id varchar\(128\) NOT NULL/);
});

test("tenant-scoped uniqueness prevents duplicate attempts and receipts", () => {
  assert.match(migration, /UNIQUE \(tenant_id,idempotency_key\)/);
  assert.match(migration, /UNIQUE \(tenant_id,payment_attempt_id,callback_key\)/);
  assert.match(migration, /UNIQUE \(tenant_id,order_id\)/);
});

test("unknown is a stored state and not coerced to failure or zero", () => {
  assert.match(migration, /'REQUESTED','APPROVED','DECLINED','CANCELLED','UNKNOWN'/);
  assert.match(state, /PAYMENT_SIMULATION_RESULT_UNKNOWN/);
  assert.doesNotMatch(store, /amountMinor\s*\|\|\s*0/);
});

test("callback event evidence is append-only", () => {
  assert.match(migration, /BEFORE UPDATE OR DELETE ON retail_payment_simulation_events/);
  assert.match(migration, /RETAIL_PAYMENT_SIMULATION_EVENTS_ARE_APPEND_ONLY/);
});

test("store has no provider, network or collection call", () => {
  assert.doesNotMatch(store, /fetch\(|axios|https?:\/\//i);
  assert.doesNotMatch(store, /card_number|pan|pin|cvv/i);
});

test("router requires an explicit simulation mode", () => {
  assert.equal((router.match(/z\.literal\("SIMULATION"\)/g) ?? []).length, 1);
  assert.equal((router.match(/mode: simulationMode/g) ?? []).length, 5);
  assert.match(store, /collected: false/);
});

test("recent operational readback is bounded, stable, redacted and grouped by currency", () => {
  assert.match(store, /listRecentPaymentSimulationAttempts/);
  assert.match(store, /\(created_at,payment_attempt_id\) </);
  assert.match(store, /LIMIT \$\{pageSize\}/);
  assert.match(store, /GROUP BY currency ORDER BY currency/);
  assert.match(store, /approved_amount_minor/);
  assert.match(store, /redacted: true/);
  assert.match(router, /listRecent:[\s\S]*limit: z\.number\(\)\.int\(\)\.min\(1\)\.max\(50\)/);
  assert.match(router, /PAYMENT_SIMULATION_LIST_CURSOR_INCOMPLETE/);
});

test("cashier access is tenant and terminal scoped", () => {
  assert.match(router, /tenant_id=\$\{ctx\.tenantId\}/);
  assert.match(router, /cash_drawer_ref=\$\{terminalId\}/);
  assert.match(router, /role_key='CASHIER_BUYER'/);
});

test("receipt requires approval and is replay safe", () => {
  assert.match(store, /assertPaymentSimulationReceiptAllowed\(attempt\.state\)/);
  assert.match(store, /return \{ receipt: replay, replayed: true \}/);
  assert.match(store, /PAYMENT_SIMULATION_ORDER_ALREADY_COMPLETED/);
});

test("integration gate covers the required failure and restart cases", () => {
  for (const marker of [
    "success", "decline", "cancel", "timeout", "disconnect", "late authoritative",
    "duplicate callback", "reopening", "foreign reads", "simulated restart",
  ]) assert.match(integration.toLowerCase(), new RegExp(marker));
});

test("integration gate never claims a real provider or collection", () => {
  assert.doesNotMatch(integration, /mada api|provider sdk|charge\(|capture\(/i);
  assert.match(integration, /collected: false/);
});
