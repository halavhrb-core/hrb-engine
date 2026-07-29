import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAmortizationSchedule,
  classifyLeaseExemption,
  LeaseRuleError,
  measureLease,
  presentValueMinor,
  remeasureLease
} from "../../packages/leases/dist/index.js";

const baseMeasurement = Object.freeze({
  tenantId: "tenant-a",
  legalEntityId: "entity-a",
  branchId: "branch-a",
  currency: "SAR",
  paymentsMinor: [10_000n, 10_000n],
  periodicRatePpm: 100_000n,
  ruleSetVersion: "ifrs16-2026.1"
});

test("lease present value and amortization use deterministic integer minor units", () => {
  assert.equal(presentValueMinor([11_000n], 100_000n), 10_000n);
  const measurement = measureLease(baseMeasurement);
  assert.equal(measurement.liabilityInitialMinor, 17_355n);
  assert.deepEqual(buildAmortizationSchedule(measurement), [
    {
      period: 1,
      openingLiabilityMinor: 17_355n,
      interestMinor: 1_736n,
      paymentMinor: 10_000n,
      closingLiabilityMinor: 9_091n
    },
    {
      period: 2,
      openingLiabilityMinor: 9_091n,
      interestMinor: 909n,
      paymentMinor: 10_000n,
      closingLiabilityMinor: 0n
    }
  ]);
});

test("right-of-use measurement includes reviewed costs, prepayments, and incentives", () => {
  const measurement = measureLease({
    ...baseMeasurement,
    initialDirectCostsMinor: 600n,
    prepaymentsMinor: 400n,
    incentivesMinor: 250n
  });
  assert.equal(measurement.initialDirectCostsMinor, 600n);
  assert.equal(measurement.prepaymentsMinor, 400n);
  assert.equal(measurement.incentivesMinor, 250n);
  assert.equal(measurement.rouCarryingMinor, 18_105n);
  assert.equal(Object.isFrozen(measurement), true);
  assert.equal(Object.isFrozen(measurement.paymentsMinor), true);
});

test("lease exemption classification is versioned and requires an approved rule set", () => {
  const rules = {
    version: "ifrs16-2026.1",
    effectiveOn: "2026-01-01",
    approvedBy: "accounting-policy-owner",
    shortTermMaxMonths: 12,
    lowValueThresholdMinor: 20_000n
  };
  assert.equal(classifyLeaseExemption({
    termMonths: 12,
    hasPurchaseOption: false,
    underlyingAssetValueMinor: 100_000n
  }, rules), "short_term");
  assert.equal(classifyLeaseExemption({
    termMonths: 24,
    hasPurchaseOption: false,
    underlyingAssetValueMinor: 15_000n
  }, rules), "low_value");
  assert.equal(classifyLeaseExemption({
    termMonths: 12,
    hasPurchaseOption: true,
    underlyingAssetValueMinor: 100_000n
  }, rules), "none");
  assert.throws(
    () => classifyLeaseExemption({
      termMonths: 12,
      hasPurchaseOption: false,
      underlyingAssetValueMinor: 1n
    }, { ...rules, approvedBy: "" }),
    (error) => error instanceof LeaseRuleError && error.code === "LEASE_RULE_APPROVER_REQUIRED"
  );
});

test("remeasurement preserves scope and reports the liability adjustment", () => {
  const previous = measureLease(baseMeasurement);
  const result = remeasureLease(
    previous,
    [12_000n, 12_000n],
    100_000n,
    "ifrs16-2026.2",
    15_000n
  );
  assert.equal(result.tenantId, previous.tenantId);
  assert.equal(result.legalEntityId, previous.legalEntityId);
  assert.equal(result.branchId, previous.branchId);
  assert.equal(
    result.liabilityAdjustmentMinor,
    result.remeasuredLiabilityMinor - result.previousLiabilityMinor
  );
  assert.equal(
    result.remeasuredRouCarryingMinor,
    15_000n + result.liabilityAdjustmentMinor
  );
  assert.equal(result.rouAdjustmentMinor, result.liabilityAdjustmentMinor);
  assert.ok(result.liabilityAdjustmentMinor > 0n);
});

test("invalid lease inputs fail closed", () => {
  assert.throws(
    () => measureLease({ ...baseMeasurement, paymentsMinor: [] }),
    (error) => error instanceof LeaseRuleError && error.code === "LEASE_PAYMENTS_REQUIRED"
  );
  assert.throws(
    () => measureLease({ ...baseMeasurement, currency: "sar" }),
    (error) => error instanceof LeaseRuleError && error.code === "LEASE_CURRENCY_INVALID"
  );
  assert.throws(
    () => measureLease({ ...baseMeasurement, periodicRatePpm: -1n }),
    (error) => error instanceof LeaseRuleError && error.code === "LEASE_RATE_NEGATIVE"
  );
  assert.throws(
    () => measureLease({ ...baseMeasurement, paymentsMinor: [0n] }),
    (error) => error instanceof LeaseRuleError && error.code === "LEASE_PAYMENT_NOT_POSITIVE"
  );
});
