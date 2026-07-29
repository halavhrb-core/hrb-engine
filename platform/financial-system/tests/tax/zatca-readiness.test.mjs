import assert from "node:assert/strict";
import test from "node:test";
import {
  assertInvoiceChain,
  encodeQrTlv,
  resolveZatcaGate,
  ZatcaReadinessError
} from "../../packages/zatca-readiness/dist/index.js";

const hash = `${"A".repeat(43)}=`;

test("ZATCA readiness is disabled by default and requires explicit trust plus a reference", () => {
  assert.deepEqual(resolveZatcaGate({}), {
    enabled: false, mode: "disabled", reason: "disabled"
  });
  assert.deepEqual(resolveZatcaGate({ mode: "simulation", trustFlag: "0" }), {
    enabled: false, mode: "simulation", reason: "external_integrations_disabled"
  });
  assert.deepEqual(resolveZatcaGate({
    mode: "simulation", externalIntegrationsEnabled: "true", trustFlag: "0"
  }), {
    enabled: false, mode: "simulation", reason: "trust_not_granted"
  });
  assert.deepEqual(resolveZatcaGate({
    mode: "simulation", externalIntegrationsEnabled: "true", trustFlag: "1"
  }), {
    enabled: false, mode: "simulation", reason: "csid_reference_missing"
  });
  assert.deepEqual(resolveZatcaGate({
    mode: "simulation",
    externalIntegrationsEnabled: "true",
    trustFlag: "1",
    simulationCsidRef: "vault-ref-simulation"
  }), {
    enabled: true,
    mode: "simulation",
    reason: "enabled",
    csidRef: "vault-ref-simulation"
  });
});

test("simulation and production references cannot substitute for each other", () => {
  assert.equal(resolveZatcaGate({
    mode: "production",
    externalIntegrationsEnabled: "true",
    trustFlag: "1",
    simulationCsidRef: "simulation-only"
  }).enabled, false);
  assert.equal(resolveZatcaGate({
    mode: "production",
    externalIntegrationsEnabled: "true",
    trustFlag: "1",
    productionCsidRef: "vault-ref-production"
  }).enabled, true);
});

test("invoice chain validates tenant sequence and SHA-256 base64 shapes", () => {
  assert.doesNotThrow(() => assertInvoiceChain({
    tenantId: "tenant-a",
    previousIcv: 40n,
    icv: 41n,
    pihBase64: hash,
    invoiceHashBase64: hash
  }));
  assert.throws(
    () => assertInvoiceChain({
      tenantId: "tenant-a",
      previousIcv: 40n,
      icv: 42n,
      pihBase64: hash,
      invoiceHashBase64: hash
    }),
    (error) => error instanceof ZatcaReadinessError &&
      error.code === "ZATCA_ICV_SEQUENCE_BROKEN"
  );
  assert.throws(
    () => assertInvoiceChain({
      tenantId: "tenant-a",
      icv: 1n,
      pihBase64: "not-a-hash",
      invoiceHashBase64: hash
    }),
    (error) => error instanceof ZatcaReadinessError && error.code === "ZATCA_HASH_INVALID"
  );
});

test("QR payload encodes exactly nine ordered UTF-8 TLV tags", () => {
  const encoded = encodeQrTlv([
    { tag: 1, value: "البائع" },
    { tag: 2, value: "300000000000003" },
    { tag: 3, value: "2026-07-29T10:00:00Z" },
    { tag: 4, value: "115.00" },
    { tag: 5, value: "15.00" },
    { tag: 6, value: hash },
    { tag: 7, value: "signature" },
    { tag: 8, value: "public-key" },
    { tag: 9, value: "ca-signature" }
  ]);
  assert.equal(encoded[0], 1);
  assert.equal(encoded[1], new TextEncoder().encode("البائع").length);
  assert.ok(encoded.length > 18);
  assert.throws(
    () => encodeQrTlv([
      { tag: 2, value: "wrong-order" },
      ...Array.from({ length: 8 }, (_, index) => ({
        tag: index + 2,
        value: "value"
      }))
    ]),
    (error) => error instanceof ZatcaReadinessError && error.code === "ZATCA_QR_TAG_ORDER"
  );
});
