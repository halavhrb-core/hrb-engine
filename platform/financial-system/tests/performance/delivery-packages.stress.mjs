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
import {
  evaluateGuarantee
} from "../../packages/guarantees/dist/index.js";

const iterations = 25_000;
const guaranteeRules = Object.freeze({
  version: "guarantee-stress-1",
  effectiveOn: "2026-01-01",
  approvedBy: "policy-approver",
  currency: "SAR",
  policyLimitMinor: 100_000_000n,
  tier2FromMinor: 5_000_000n,
  tier3FromMinor: 25_000_000n,
  elevatedGoods: ["pharma", "high_value"],
  premiumRatePpmByGoods: { general: 5_000n },
  domesticRouteFactorPpm: 1_000_000n,
  telematicsDiscountPpm: 0n
});
const guaranteeInstrument = Object.freeze({
  id: "instrument-stress",
  tenantId: "tenant-a",
  legalEntityId: "entity-a",
  branchId: "branch-a",
  kind: "open_cargo_policy",
  reference: "vault-ref-stress",
  currency: "SAR",
  issuerApproved: true,
  coverageLimitMinor: 100_000_000n,
  validFrom: "2026-01-01",
  validTo: "2026-12-31",
  coveredGoods: ["general"],
  coversCrossBorder: false,
  reeferBreakdownClause: false
});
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

  const guarantee = evaluateGuarantee({
    shipmentReference: `shipment-${index}`,
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    shipDate: "2026-07-29",
    declaredValueMinor: 10_000_000n,
    currency: "SAR",
    goodsClass: "general",
    crossBorder: false,
    reeferRequired: false,
    signatureLevel: "simple",
    telematicsActive: false,
    evaluatedByActorId: "accountant-1",
    approvals: [],
    instruments: [guaranteeInstrument]
  }, guaranteeRules);
  assert.equal(guarantee.approved, true);
  checksum += guarantee.premiumEstimateMinor;
}

assert.ok(checksum > 0n);
console.log(JSON.stringify({
  iterations,
  leaseScheduleLines: iterations * 24,
  advisoryLifecycles: iterations,
  invoiceChainChecks: iterations,
  qrPayloads: iterations,
  guaranteeEvaluations: iterations,
  elapsedMs: Math.round(performance.now() - startedAt),
  errors: 0
}));
