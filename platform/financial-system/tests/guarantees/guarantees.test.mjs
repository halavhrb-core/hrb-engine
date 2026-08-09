import assert from "node:assert/strict";
import test from "node:test";
import {
  assertGuaranteeRuleSet,
  createBordereauRow,
  estimatePremiumMinor,
  evaluateGuarantee,
  GuaranteeRuleError,
  resolveGuaranteeRequirements
} from "../../packages/guarantees/dist/index.js";

const rules = Object.freeze({
  version: "guarantee-2026.1",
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
    pharma: 10_000n
  },
  domesticRouteFactorPpm: 1_000_000n,
  crossBorderRouteFactorPpm: 1_250_000n,
  telematicsDiscountPpm: 100_000n
});

function instrument(overrides = {}) {
  return Object.freeze({
    id: "instrument-base",
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    kind: "open_cargo_policy",
    reference: "vault-ref-policy",
    currency: "SAR",
    issuerApproved: true,
    coverageLimitMinor: 100_000_000n,
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
    coveredGoods: ["general", "perishable", "pharma", "high_value"],
    coversCrossBorder: true,
    reeferBreakdownClause: true,
    ...overrides
  });
}

function evaluation(overrides = {}) {
  return Object.freeze({
    shipmentReference: "shipment-001",
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    shipDate: "2026-07-29",
    declaredValueMinor: 6_000_000n,
    currency: "SAR",
    goodsClass: "general",
    crossBorder: false,
    reeferRequired: false,
    signatureLevel: "simple",
    telematicsActive: false,
    evaluatedByActorId: "accountant-1",
    approvals: [],
    instruments: [instrument()],
    ...overrides
  });
}

test("rules are versioned, approved, exact, and ordered", () => {
  assert.doesNotThrow(() => assertGuaranteeRuleSet(rules));
  assert.throws(
    () => assertGuaranteeRuleSet({ ...rules, approvedBy: "" }),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_RULE_APPROVER_REQUIRED"
  );
  assert.throws(
    () => assertGuaranteeRuleSet({
      ...rules,
      tier2FromMinor: rules.tier3FromMinor
    }),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_THRESHOLDS_INVALID"
  );
  assert.throws(
    () => assertGuaranteeRuleSet({
      ...rules,
      premiumRatePpmByGoods: { general: 1.5 }
    }),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_PREMIUM_RATE_INVALID"
  );
});

test("tier resolution follows approved thresholds and elevates configured goods", () => {
  assert.equal(
    resolveGuaranteeRequirements(4_999_999n, "general", rules).tier,
    "T1_LIABILITY_ONLY"
  );
  assert.equal(
    resolveGuaranteeRequirements(5_000_000n, "general", rules).tier,
    "T2_AUTO_DECLARE"
  );
  assert.equal(
    resolveGuaranteeRequirements(25_000_000n, "general", rules).tier,
    "T3_DECLARE_PLUS"
  );
  assert.equal(
    resolveGuaranteeRequirements(1_000_000n, "pharma", rules).tier,
    "T3_DECLARE_PLUS"
  );
  const beyond = resolveGuaranteeRequirements(140_000_000n, "high_value", rules);
  assert.equal(beyond.tier, "T4_BEYOND_POLICY");
  assert.equal(beyond.baseCoverageMinor, 100_000_000n);
  assert.equal(beyond.excessCoverageMinor, 40_000_000n);
  assert.equal(beyond.dualApprovalRequired, true);
});

test("tier one is approved without an instrument and remains tenant scoped", () => {
  const decision = evaluateGuarantee(evaluation({
    declaredValueMinor: 4_000_000n,
    instruments: []
  }), rules);
  assert.equal(decision.approved, true);
  assert.equal(decision.requirements.tier, "T1_LIABILITY_ONLY");
  assert.deepEqual(decision.instrumentIds, []);
  assert.equal(decision.tenantId, "tenant-a");
  assert.equal(Object.isFrozen(decision), true);
  assert.equal(Object.isFrozen(decision.requirements), true);
});

test("tier two accepts verified open cargo coverage and estimates exact minor units", () => {
  const decision = evaluateGuarantee(evaluation({
    declaredValueMinor: 10_000_000n,
    telematicsActive: true
  }), rules);
  assert.equal(decision.approved, true);
  assert.deepEqual(decision.instrumentIds, ["instrument-base"]);
  assert.equal(decision.premiumEstimateMinor, 45_000n);
  assert.equal(
    estimatePremiumMinor({
      declaredValueMinor: 10_000_000n,
      currency: "SAR",
      goodsClass: "general",
      crossBorder: false,
      telematicsActive: true
    }, rules),
    45_000n
  );
});

test("tier three fails closed on signature, sensor, seal, and reefer coverage", () => {
  const decision = evaluateGuarantee(evaluation({
    declaredValueMinor: 30_000_000n,
    goodsClass: "perishable",
    reeferRequired: true,
    signatureLevel: "simple",
    sensorCheckPassed: false,
    electronicSealVerified: false,
    instruments: [instrument({ reeferBreakdownClause: false })]
  }), rules);
  assert.equal(decision.approved, false);
  assert.deepEqual(decision.reasonCodes, [
    "INSTRUMENT_REEFER_NOT_COVERED",
    "SIGNATURE_LEVEL_INSUFFICIENT",
    "SENSOR_CHECK_REQUIRED",
    "ELECTRONIC_SEAL_REQUIRED"
  ]);
});

test("instrument scope, currency, issuer, date, goods, route, and limit are enforced", () => {
  const decision = evaluateGuarantee(evaluation({
    declaredValueMinor: 30_000_000n,
    crossBorder: true,
    signatureLevel: "advanced",
    sensorCheckPassed: true,
    electronicSealVerified: true,
    instruments: [instrument({
      tenantId: "tenant-b",
      currency: "USD",
      issuerApproved: false,
      coverageLimitMinor: 1n,
      validTo: "2026-01-02",
      coveredGoods: ["perishable"],
      coversCrossBorder: false
    })]
  }), rules);
  assert.equal(decision.approved, false);
  assert.deepEqual(decision.reasonCodes, [
    "INSTRUMENT_SCOPE_MISMATCH",
    "INSTRUMENT_CURRENCY_MISMATCH",
    "INSTRUMENT_ISSUER_NOT_APPROVED",
    "INSTRUMENT_COVERAGE_INSUFFICIENT",
    "INSTRUMENT_NOT_EFFECTIVE",
    "INSTRUMENT_GOODS_NOT_COVERED",
    "INSTRUMENT_CROSS_BORDER_NOT_COVERED"
  ]);
});

test("tier four requires base coverage, excess coverage, and two independent approvals", () => {
  const approved = evaluateGuarantee(evaluation({
    declaredValueMinor: 140_000_000n,
    goodsClass: "high_value",
    signatureLevel: "qualified",
    sensorCheckPassed: true,
    electronicSealVerified: true,
    approvals: [
      { actorId: "tenant-admin-1", role: "tenant_admin" },
      { actorId: "finance-manager-1", role: "finance_manager" }
    ],
    instruments: [
      instrument(),
      instrument({
        id: "instrument-excess",
        kind: "bank_guarantee",
        reference: "vault-ref-bank-guarantee",
        coverageLimitMinor: 40_000_000n,
        coveredGoods: []
      })
    ]
  }), rules);
  assert.equal(approved.approved, true);
  assert.deepEqual(approved.instrumentIds, ["instrument-base", "instrument-excess"]);

  const missingExcess = evaluateGuarantee(evaluation({
    declaredValueMinor: 140_000_000n,
    goodsClass: "high_value",
    signatureLevel: "qualified",
    sensorCheckPassed: true,
    electronicSealVerified: true,
    approvals: [
      { actorId: "tenant-admin-1", role: "tenant_admin" },
      { actorId: "finance-manager-1", role: "finance_manager" }
    ]
  }), rules);
  assert.equal(missingExcess.approved, false);
  assert.deepEqual(missingExcess.reasonCodes, ["EXCESS_INSTRUMENT_REQUIRED"]);
});

test("tier four rejects one-person approval and evaluator self-approval", () => {
  const sharedActor = evaluateGuarantee(evaluation({
    declaredValueMinor: 140_000_000n,
    goodsClass: "high_value",
    signatureLevel: "qualified",
    sensorCheckPassed: true,
    electronicSealVerified: true,
    approvals: [
      { actorId: "accountant-1", role: "tenant_admin" },
      { actorId: "accountant-1", role: "finance_manager" }
    ],
    instruments: [
      instrument(),
      instrument({
        id: "instrument-excess",
        kind: "bank_guarantee",
        reference: "vault-ref-bank-guarantee",
        coverageLimitMinor: 40_000_000n,
        coveredGoods: []
      })
    ]
  }), rules);
  assert.equal(sharedActor.approved, false);
  assert.deepEqual(sharedActor.reasonCodes, [
    "DUAL_APPROVAL_ACTORS_MUST_DIFFER",
    "EVALUATOR_APPROVAL_PROHIBITED"
  ]);
});

test("premium remains absent until the relevant reviewed quote inputs exist", () => {
  assert.equal(estimatePremiumMinor(evaluation({
    goodsClass: "high_value"
  }), rules), null);
  assert.equal(estimatePremiumMinor(evaluation({
    crossBorder: true
  }), { ...rules, crossBorderRouteFactorPpm: undefined }), null);
  assert.equal(estimatePremiumMinor(evaluation({
    currency: "USD"
  }), rules), null);
});

test("bordereau rows are created only from approved decisions", () => {
  const approved = evaluateGuarantee(evaluation(), rules);
  const row = createBordereauRow({
    decision: approved,
    manifestReference: "manifest-001",
    originCode: "SA-RYD",
    destinationCode: "SA-JED",
    vehicleReference: "fleet-vehicle-001"
  });
  assert.equal(row.insuredValueMinor, 6_000_000n);
  assert.equal(row.route, "SA-RYD->SA-JED");
  assert.deepEqual(row.instrumentIds, ["instrument-base"]);
  assert.equal(Object.isFrozen(row), true);

  const rejected = evaluateGuarantee(evaluation({
    instruments: []
  }), rules);
  assert.throws(
    () => createBordereauRow({
      decision: rejected,
      manifestReference: "manifest-002",
      originCode: "SA-RYD",
      destinationCode: "SA-JED",
      vehicleReference: "fleet-vehicle-002"
    }),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_DECISION_NOT_APPROVED"
  );
});

test("malformed and future-dated inputs fail before a decision is emitted", () => {
  assert.throws(
    () => evaluateGuarantee(evaluation({ currency: "sar" }), rules),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_CURRENCY_INVALID"
  );
  assert.throws(
    () => evaluateGuarantee(evaluation({ shipDate: "2025-12-31" }), rules),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_RULE_NOT_EFFECTIVE"
  );
  assert.throws(
    () => evaluateGuarantee(evaluation({ crossBorder: "false" }), rules),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_CROSS_BORDER_INVALID"
  );
  assert.throws(
    () => evaluateGuarantee(evaluation({
      instruments: [instrument({ issuerApproved: "yes" })]
    }), rules),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_INSTRUMENT_ISSUER_STATUS_INVALID"
  );
  assert.throws(
    () => evaluateGuarantee(evaluation({
      instruments: [instrument(), instrument()]
    }), rules),
    (error) => error instanceof GuaranteeRuleError &&
      error.code === "GUARANTEE_INSTRUMENT_ID_DUPLICATE"
  );
});
