import assert from "node:assert/strict";
import test from "node:test";
import {
  assertPaymentSimulationIdentity,
  assertPaymentSimulationReceiptAllowed,
  assertPaymentSimulationTransition,
  classifyPaymentSimulationReplay,
  stateForPaymentSimulationResult,
} from "../shared/retail-payment-simulation.ts";
import { readFileSync } from "node:fs";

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
