import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildAmortizationSchedule,
  measureLease
} from "../../packages/leases/dist/index.js";
import {
  applyProposal,
  approveProposal,
  createProposal,
  reviewProposal
} from "../../packages/advisory/dist/index.js";
import {
  assertInvoiceChain,
  encodeQrTlv
} from "../../packages/zatca-readiness/dist/index.js";

const iterations = 25_000;
const startedAt = performance.now();
let checksum = 0n;

for (let index = 0; index < iterations; index += 1) {
  const measurement = measureLease({
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    currency: "SAR",
    paymentsMinor: Array.from({ length: 24 }, () => 10_000n),
    periodicRatePpm: 5_000n,
    ruleSetVersion: "ifrs16-stress-1"
  });
  const schedule = buildAmortizationSchedule(measurement);
  checksum += schedule.at(-1).closingLiabilityMinor;

  const proposed = createProposal({
    id: `proposal-${index}`,
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    proposalType: "journal-draft",
    payload: { index },
    dataClassification: "S2",
    proposedBy: "ai_agent",
    proposedAt: "2026-07-29T10:00:00.000Z"
  });
  const reviewed = reviewProposal(proposed, "reviewer", "2026-07-29T10:01:00.000Z");
  const approved = approveProposal(reviewed, "approver", "2026-07-29T10:02:00.000Z");
  assert.equal(
    applyProposal(approved, "finance-manager", "2026-07-29T10:03:00.000Z").status,
    "applied"
  );

  const hash = `${"A".repeat(43)}=`;
  assertInvoiceChain({
    tenantId: "tenant-a",
    previousIcv: BigInt(index),
    icv: BigInt(index + 1),
    pihBase64: hash,
    invoiceHashBase64: hash
  });
  checksum += BigInt(encodeQrTlv([
    { tag: 1, value: "seller" },
    { tag: 2, value: "300000000000003" },
    { tag: 3, value: "2026-07-29T10:00:00Z" },
    { tag: 4, value: "115.00" },
    { tag: 5, value: "15.00" },
    { tag: 6, value: hash },
    { tag: 7, value: "signature" },
    { tag: 8, value: "public-key" },
    { tag: 9, value: "ca-signature" }
  ]).length);
}

assert.ok(checksum > 0n);
console.log(JSON.stringify({
  iterations,
  leaseScheduleLines: iterations * 24,
  advisoryLifecycles: iterations,
  invoiceChainChecks: iterations,
  qrPayloads: iterations,
  elapsedMs: Math.round(performance.now() - startedAt),
  errors: 0
}));
