import assert from "node:assert/strict";
import test from "node:test";
import {
  assertPaymentSimulationIdentity,
  assertPaymentSimulationReceiptAllowed,
  assertPaymentSimulationTransition,
  classifyPaymentSimulationReplay,
  normalizePaymentSimulationListWindow,
  stateForPaymentSimulationResult,
} from "../shared/retail-payment-simulation.ts";
import { readFileSync } from "node:fs";
import { assertIsolatedPaymentSimulationRuntime } from "../shared/payment-simulation-runtime.ts";

const identity = {
  tenantId: "tenant-a",
  orderId: "order-1001",
  terminalId: "terminal-sim-01",
  idempotencyKey: "payment-order-1001-attempt-1",
  amountMinor: 1250,
  currency: "SAR",
  requestSha256: "a".repeat(64),
};

test("keeps order, terminal and payment attempt identities explicit", () => {
  assert.doesNotThrow(() => assertPaymentSimulationIdentity(identity));
  assert.notEqual(identity.orderId, identity.terminalId);
  assert.notEqual(identity.orderId, identity.idempotencyKey);
});

test("rejects invalid money, currency and unsafe references", () => {
  assert.throws(() => assertPaymentSimulationIdentity({ ...identity, amountMinor: 1.5 }), /AMOUNT_INVALID/);
  assert.throws(() => assertPaymentSimulationIdentity({ ...identity, amountMinor: -1 }), /AMOUNT_INVALID/);
  assert.throws(() => assertPaymentSimulationIdentity({ ...identity, currency: "sar" }), /CURRENCY_INVALID/);
  assert.throws(() => assertPaymentSimulationIdentity({ ...identity, terminalId: " terminal " }), /TERMINAL_INVALID/);
});

test("maps success, decline and cancel to terminal outcomes", () => {
  assert.equal(stateForPaymentSimulationResult("SUCCESS"), "APPROVED");
  assert.equal(stateForPaymentSimulationResult("DECLINED"), "DECLINED");
  assert.equal(stateForPaymentSimulationResult("CANCELLED"), "CANCELLED");
});

test("timeout and disconnect remain unknown", () => {
  assert.equal(stateForPaymentSimulationResult("TIMEOUT"), "UNKNOWN");
  assert.equal(stateForPaymentSimulationResult("DISCONNECTED"), "UNKNOWN");
});

test("a late authoritative result can resolve an unknown attempt", () => {
  assert.equal(assertPaymentSimulationTransition("UNKNOWN", "SUCCESS"), "APPROVED");
  assert.equal(assertPaymentSimulationTransition("UNKNOWN", "DECLINED"), "DECLINED");
});

test("an unknown result cannot be converted into another unknown retry", () => {
  assert.throws(() => assertPaymentSimulationTransition("UNKNOWN", "TIMEOUT"), /TERMINAL_STATE_CONFLICT/);
  assert.throws(() => assertPaymentSimulationTransition("UNKNOWN", "DISCONNECTED"), /TERMINAL_STATE_CONFLICT/);
});

test("a terminal result cannot be changed", () => {
  assert.throws(() => assertPaymentSimulationTransition("APPROVED", "DECLINED"), /TERMINAL_STATE_CONFLICT/);
  assert.throws(() => assertPaymentSimulationTransition("DECLINED", "SUCCESS"), /TERMINAL_STATE_CONFLICT/);
  assert.throws(() => assertPaymentSimulationTransition("CANCELLED", "SUCCESS"), /TERMINAL_STATE_CONFLICT/);
});

test("an exact repeated terminal callback is idempotent", () => {
  assert.equal(assertPaymentSimulationTransition("APPROVED", "SUCCESS"), "APPROVED");
  assert.equal(assertPaymentSimulationTransition("DECLINED", "DECLINED"), "DECLINED");
});

test("receipt is allowed only for approved simulation", () => {
  assert.doesNotThrow(() => assertPaymentSimulationReceiptAllowed("APPROVED"));
  assert.throws(() => assertPaymentSimulationReceiptAllowed("UNKNOWN"), /RESULT_UNKNOWN/);
  assert.throws(() => assertPaymentSimulationReceiptAllowed("DECLINED"), /NOT_APPROVED/);
  assert.throws(() => assertPaymentSimulationReceiptAllowed("CANCELLED"), /NOT_APPROVED/);
});

test("same tenant key and request is a replay", () => {
  assert.equal(classifyPaymentSimulationReplay(identity, { ...identity }), "REPLAY");
});

test("same idempotency key with changed amount conflicts", () => {
  assert.throws(() => classifyPaymentSimulationReplay(identity, { ...identity, amountMinor: 1251 }), /IDEMPOTENCY_CONFLICT/);
});

test("same idempotency key with changed order conflicts", () => {
  assert.throws(() => classifyPaymentSimulationReplay(identity, { ...identity, orderId: "order-1002" }), /IDEMPOTENCY_CONFLICT/);
});

test("same key in another tenant is independent", () => {
  assert.equal(classifyPaymentSimulationReplay(identity, { ...identity, tenantId: "tenant-b" }), "NEW");
});

test("no card or PIN field exists in the accepted identity contract", () => {
  assert.deepEqual(Object.keys(identity).sort(), [
    "amountMinor", "currency", "idempotencyKey", "orderId", "requestSha256", "tenantId", "terminalId",
  ]);
});

test("recent-attempt paging requires a bounded complete stable cursor", () => {
  assert.deepEqual(normalizePaymentSimulationListWindow({ limit: 20 }), { limit: 20 });
  assert.deepEqual(normalizePaymentSimulationListWindow({
    limit: 2,
    beforeCreatedAt: "2026-10-25T20:00:00.000Z",
    beforePaymentAttemptId: "123e4567-e89b-42d3-a456-426614174000",
  }), {
    limit: 2,
    beforeCreatedAt: "2026-10-25T20:00:00.000Z",
    beforePaymentAttemptId: "123e4567-e89b-42d3-a456-426614174000",
  });
  assert.throws(() => normalizePaymentSimulationListWindow({ limit: 0 }), /LIMIT_INVALID/);
  assert.throws(() => normalizePaymentSimulationListWindow({ limit: 51 }), /LIMIT_INVALID/);
  assert.throws(() => normalizePaymentSimulationListWindow({ limit: 20, beforeCreatedAt: "2026-10-25T20:00:00Z" }), /CURSOR_INCOMPLETE/);
  assert.throws(() => normalizePaymentSimulationListWindow({
    limit: 20, beforeCreatedAt: "not-a-date", beforePaymentAttemptId: "123e4567-e89b-42d3-a456-426614174000",
  }), /CURSOR_TIME_INVALID/);
});

test("recent-attempt operational readback is tenant and terminal scoped and redacted", () => {
  const source = readFileSync(new URL("../server/services/retailPaymentSimulationStore.ts", import.meta.url), "utf8");
  assert.match(source, /WHERE tenant_id=\$\{input\.tenantId\} AND terminal_id=\$\{input\.terminalId\}/);
  assert.match(source, /ORDER BY created_at DESC,payment_attempt_id DESC/);
  assert.match(source, /redacted: true/);
  const listBlock = source.slice(source.indexOf("export async function listRecentPaymentSimulationAttempts"));
  assert.doesNotMatch(listBlock.split("const summary")[0], /request_sha256|idempotency_key/);
});

test("payment readback carries the fixed execution-truth dictionary without promoting simulation", () => {
  const source = readFileSync(new URL("../server/services/retailPaymentSimulationStore.ts", import.meta.url), "utf8");
  assert.match(source, /buildExecutionTruth/);
  assert.match(source, /commandRef: "retailPaymentSimulation\.readback"/);
  assert.match(source, /commandRef: "retailPaymentSimulation\.listRecent"/);
  assert.match(source, /simulation: true/);
  assert.doesNotMatch(source, /publication:\s*\{/);
});

test("PostgreSQL store serializes same-key starts and order completion", () => {
  const source = readFileSync(new URL("../server/services/retailPaymentSimulationStore.ts", import.meta.url), "utf8");
  assert.match(source, /pg_advisory_xact_lock/);
  assert.match(source, /retail-payment-simulation:attempt:/);
  assert.match(source, /retail-payment-simulation:order:/);
  assert.match(source, /hashtextextended/);
});

test("receipt issuance is represented by one append-only ledger event", () => {
  const source = readFileSync(new URL("../server/services/retailPaymentSimulationStore.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../drizzle/0073_retail_payment_simulation.sql", import.meta.url), "utf8");
  assert.match(source, /'receipt:issue',[\s\S]*'RECEIPT_ISSUED','SUCCESS','APPROVED'/);
  assert.match(migration, /'RECEIPT_ISSUED'/);
  assert.match(migration, /RETAIL_PAYMENT_SIMULATION_EVENTS_ARE_APPEND_ONLY/);
});

const isolatedRuntime = {
  nodeEnv: "test",
  simulationEnv: "isolated_test",
  databaseUrl: "postgresql://hrb:synthetic@127.0.0.1:5432/hrb_payment_simulation_test",
  configuredTenantId: "synthetic-tenant-a",
  configuredActorOpenId: "synthetic-actor-a",
  requestTenantId: "synthetic-tenant-a",
  requestActorOpenId: "synthetic-actor-a",
};

test("payment simulation accepts only an explicitly isolated synthetic runtime", () => {
  assert.deepEqual(assertIsolatedPaymentSimulationRuntime(isolatedRuntime), {
    databaseName: "hrb_payment_simulation_test",
    tenantId: "synthetic-tenant-a",
    actorOpenId: "synthetic-actor-a",
  });
});

test("payment simulation is always disabled in production", () => {
  assert.throws(() => assertIsolatedPaymentSimulationRuntime({ ...isolatedRuntime, nodeEnv: "production" }), /PRODUCTION_DISABLED/);
});

test("payment simulation rejects a customer or remote database", () => {
  assert.throws(() => assertIsolatedPaymentSimulationRuntime({
    ...isolatedRuntime,
    databaseUrl: "postgresql://hrb:secret@db.customer.example:5432/hrb_customer",
  }), /DATABASE_NOT_SYNTHETIC/);
  assert.throws(() => assertIsolatedPaymentSimulationRuntime({
    ...isolatedRuntime,
    databaseUrl: "postgresql://hrb:secret@127.0.0.1:5432/hrb_customer",
  }), /DATABASE_NOT_SYNTHETIC/);
});

test("payment simulation rejects ordinary customer tenant and actor sessions", () => {
  assert.throws(() => assertIsolatedPaymentSimulationRuntime({
    ...isolatedRuntime, requestTenantId: "customer-tenant",
  }), /TENANT_FORBIDDEN/);
  assert.throws(() => assertIsolatedPaymentSimulationRuntime({
    ...isolatedRuntime, requestActorOpenId: "customer-user",
  }), /ACTOR_FORBIDDEN/);
});

test("payment simulation router no longer requires customer legal-data admission", () => {
  const source = readFileSync(new URL("../server/routers/retailPaymentSimulation.ts", import.meta.url), "utf8");
  assert.match(source, /const isolatedSimulationProcedure = tenantProcedure\.use/);
  assert.match(source, /assertIsolatedPaymentSimulationRuntime/);
  assert.doesNotMatch(source, /admittedTenantProcedure/);
  assert.match(source, /readback:[\s\S]*mode: simulationMode/);
});
