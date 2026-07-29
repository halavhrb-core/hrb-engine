import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateGuarantee,
  resolveGuaranteeRequirements
} from "../../packages/guarantees/dist/index.js";

const rules = Object.freeze({
  version: "guarantee-property-1",
  effectiveOn: "2026-01-01",
  approvedBy: "policy-approver",
  currency: "SAR",
  policyLimitMinor: 100_000_000n,
  tier2FromMinor: 5_000_000n,
  tier3FromMinor: 25_000_000n,
  elevatedGoods: ["pharma", "high_value"],
  premiumRatePpmByGoods: {
    general: 5_000n,
    perishable: 7_500n,
    pharma: 10_000n,
    high_value: 12_500n
  },
  domesticRouteFactorPpm: 1_000_000n,
  crossBorderRouteFactorPpm: 1_250_000n,
  telematicsDiscountPpm: 100_000n
});

const goodsClasses = ["general", "perishable", "pharma", "high_value"];

function baseInstrument(index, coverageLimitMinor) {
  return {
    id: `policy-${index}`,
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    kind: "open_cargo_policy",
    reference: `policy-ref-${index}`,
    currency: "SAR",
    issuerApproved: true,
    coverageLimitMinor,
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
    coveredGoods: goodsClasses,
    coversCrossBorder: true,
    reeferBreakdownClause: true
  };
}

test("one thousand deterministic values preserve tier and approval invariants", () => {
  for (let index = 0; index < 1_000; index += 1) {
    const declaredValueMinor =
      BigInt((index * 104_729) % 160_000_000) + 1n;
    const goodsClass = goodsClasses[index % goodsClasses.length];
    const requirements = resolveGuaranteeRequirements(
      declaredValueMinor,
      goodsClass,
      rules
    );
    const instruments = [];
    if (requirements.baseCoverageMinor > 0n) {
      instruments.push(baseInstrument(index, requirements.baseCoverageMinor));
    }
    if (requirements.excessCoverageMinor > 0n) {
      instruments.push({
        ...baseInstrument(index + 10_000, requirements.excessCoverageMinor),
        id: `bank-${index}`,
        kind: "bank_guarantee",
        reference: `bank-ref-${index}`,
        coveredGoods: []
      });
    }
    const approvals = requirements.dualApprovalRequired
      ? [
          { actorId: "tenant-admin-1", role: "tenant_admin" },
          { actorId: "finance-manager-1", role: "finance_manager" }
        ]
      : [];
    const decision = evaluateGuarantee({
      shipmentReference: `shipment-${index}`,
      tenantId: "tenant-a",
      legalEntityId: "entity-a",
      branchId: "branch-a",
      shipDate: "2026-07-29",
      declaredValueMinor,
      currency: "SAR",
      goodsClass,
      crossBorder: index % 2 === 0,
      reeferRequired: index % 3 === 0,
      signatureLevel: requirements.minimumSignature,
      telematicsActive: index % 5 === 0,
      sensorCheckPassed: requirements.sensorCheckRequired,
      electronicSealVerified: requirements.electronicSealRequired,
      evaluatedByActorId: "accountant-1",
      approvals,
      instruments
    }, rules);

    assert.equal(decision.requirements.tier, requirements.tier);
    assert.equal(decision.approved, true);
    assert.deepEqual(decision.reasonCodes, []);
    assert.equal(new Set(decision.instrumentIds).size, decision.instrumentIds.length);
    assert.ok(decision.premiumEstimateMinor >= 0n);
    if (requirements.tier === "T4_BEYOND_POLICY") {
      assert.equal(
        requirements.baseCoverageMinor + requirements.excessCoverageMinor,
        declaredValueMinor
      );
      assert.equal(decision.instrumentIds.length, 2);
    }
  }
});
