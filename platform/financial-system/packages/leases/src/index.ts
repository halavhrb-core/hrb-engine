export type LeaseExemption = "none" | "short_term" | "low_value";

export interface LeaseRuleSet {
  readonly version: string;
  readonly effectiveOn: string;
  readonly approvedBy: string;
  readonly shortTermMaxMonths: number;
  readonly lowValueThresholdMinor?: bigint;
}

export interface LeaseClassificationInput {
  readonly termMonths: number;
  readonly hasPurchaseOption: boolean;
  readonly underlyingAssetValueMinor: bigint;
}

export interface LeaseMeasurementInput {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly currency: string;
  readonly paymentsMinor: readonly bigint[];
  readonly periodicRatePpm: bigint;
  readonly initialDirectCostsMinor?: bigint;
  readonly prepaymentsMinor?: bigint;
  readonly incentivesMinor?: bigint;
  readonly ruleSetVersion: string;
}

export interface LeaseMeasurement {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly currency: string;
  readonly periodicRatePpm: bigint;
  readonly paymentsMinor: readonly bigint[];
  readonly liabilityInitialMinor: bigint;
  readonly initialDirectCostsMinor: bigint;
  readonly prepaymentsMinor: bigint;
  readonly incentivesMinor: bigint;
  readonly rouCarryingMinor: bigint;
  readonly ruleSetVersion: string;
}

export interface AmortizationLine {
  readonly period: number;
  readonly openingLiabilityMinor: bigint;
  readonly interestMinor: bigint;
  readonly paymentMinor: bigint;
  readonly closingLiabilityMinor: bigint;
}

export interface LeaseRemeasurement {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly currency: string;
  readonly paymentsMinor: readonly bigint[];
  readonly periodicRatePpm: bigint;
  readonly ruleSetVersion: string;
  readonly previousLiabilityMinor: bigint;
  readonly remeasuredLiabilityMinor: bigint;
  readonly liabilityAdjustmentMinor: bigint;
  readonly previousRouCarryingMinor: bigint;
  readonly remeasuredRouCarryingMinor: bigint;
  readonly rouAdjustmentMinor: bigint;
}

export class LeaseRuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "LeaseRuleError";
  }
}

const RATE_SCALE = 1_000_000n;

function requireText(value: string, code: string, message: string): void {
  if (value.trim().length === 0) throw new LeaseRuleError(code, message);
}

function requireNonNegative(value: bigint, code: string, message: string): void {
  if (value < 0n) throw new LeaseRuleError(code, message);
}

function roundDividePositive(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new LeaseRuleError(
      "LEASE_INTERNAL_ROUNDING_INPUT",
      "Lease rounding accepts a non-negative numerator and positive denominator"
    );
  }
  return (numerator + denominator / 2n) / denominator;
}

function validateRate(ratePpm: bigint): void {
  requireNonNegative(ratePpm, "LEASE_RATE_NEGATIVE", "Periodic lease rate cannot be negative");
  if (ratePpm > 10_000_000n) {
    throw new LeaseRuleError(
      "LEASE_RATE_OUT_OF_RANGE",
      "Periodic lease rate exceeds the supported reviewed range"
    );
  }
}

function validatePayments(paymentsMinor: readonly bigint[]): void {
  if (paymentsMinor.length === 0) {
    throw new LeaseRuleError("LEASE_PAYMENTS_REQUIRED", "At least one lease payment is required");
  }
  for (const payment of paymentsMinor) {
    if (payment <= 0n) {
      throw new LeaseRuleError(
        "LEASE_PAYMENT_NOT_POSITIVE",
        "Every lease payment must be positive"
      );
    }
  }
}

export function classifyLeaseExemption(
  input: LeaseClassificationInput,
  rules: LeaseRuleSet
): LeaseExemption {
  requireText(rules.version, "LEASE_RULE_VERSION_REQUIRED", "Rule-set version is required");
  requireText(rules.approvedBy, "LEASE_RULE_APPROVER_REQUIRED", "Rule set must be approved");
  if (!Number.isInteger(rules.shortTermMaxMonths) || rules.shortTermMaxMonths <= 0) {
    throw new LeaseRuleError(
      "LEASE_SHORT_TERM_RULE_INVALID",
      "Short-term threshold must be a positive whole number of months"
    );
  }
  if (!Number.isInteger(input.termMonths) || input.termMonths <= 0) {
    throw new LeaseRuleError(
      "LEASE_TERM_INVALID",
      "Lease term must be a positive whole number of months"
    );
  }
  requireNonNegative(
    input.underlyingAssetValueMinor,
    "LEASE_ASSET_VALUE_NEGATIVE",
    "Underlying asset value cannot be negative"
  );
  if (input.termMonths <= rules.shortTermMaxMonths && !input.hasPurchaseOption) {
    return "short_term";
  }
  if (
    rules.lowValueThresholdMinor !== undefined &&
    input.underlyingAssetValueMinor <= rules.lowValueThresholdMinor
  ) {
    return "low_value";
  }
  return "none";
}

export function presentValueMinor(
  paymentsMinor: readonly bigint[],
  periodicRatePpm: bigint
): bigint {
  validatePayments(paymentsMinor);
  validateRate(periodicRatePpm);
  let value = 0n;
  const denominator = RATE_SCALE + periodicRatePpm;
  for (let index = paymentsMinor.length - 1; index >= 0; index -= 1) {
    value = roundDividePositive((value + paymentsMinor[index]!) * RATE_SCALE, denominator);
  }
  return value;
}

export function measureLease(input: LeaseMeasurementInput): LeaseMeasurement {
  requireText(input.tenantId, "LEASE_TENANT_REQUIRED", "Lease tenant is required");
  requireText(input.legalEntityId, "LEASE_ENTITY_REQUIRED", "Lease legal entity is required");
  requireText(input.ruleSetVersion, "LEASE_RULE_VERSION_REQUIRED", "Rule-set version is required");
  if (!/^[A-Z]{3}$/.test(input.currency)) {
    throw new LeaseRuleError(
      "LEASE_CURRENCY_INVALID",
      "Lease currency must be an uppercase three-letter code"
    );
  }
  validatePayments(input.paymentsMinor);
  validateRate(input.periodicRatePpm);
  const initialDirectCostsMinor = input.initialDirectCostsMinor ?? 0n;
  const prepaymentsMinor = input.prepaymentsMinor ?? 0n;
  const incentivesMinor = input.incentivesMinor ?? 0n;
  requireNonNegative(
    initialDirectCostsMinor,
    "LEASE_DIRECT_COST_NEGATIVE",
    "Initial direct costs cannot be negative"
  );
  requireNonNegative(
    prepaymentsMinor,
    "LEASE_PREPAYMENT_NEGATIVE",
    "Lease prepayments cannot be negative"
  );
  requireNonNegative(
    incentivesMinor,
    "LEASE_INCENTIVE_NEGATIVE",
    "Lease incentives cannot be negative"
  );
  const liabilityInitialMinor = presentValueMinor(
    input.paymentsMinor,
    input.periodicRatePpm
  );
  const rouCarryingMinor =
    liabilityInitialMinor + initialDirectCostsMinor + prepaymentsMinor - incentivesMinor;
  if (rouCarryingMinor < 0n) {
    throw new LeaseRuleError(
      "LEASE_ROU_NEGATIVE",
      "Lease incentives cannot make the right-of-use asset negative"
    );
  }
  return Object.freeze({
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    ...(input.branchId ? { branchId: input.branchId } : {}),
    currency: input.currency,
    periodicRatePpm: input.periodicRatePpm,
    paymentsMinor: Object.freeze([...input.paymentsMinor]),
    liabilityInitialMinor,
    initialDirectCostsMinor,
    prepaymentsMinor,
    incentivesMinor,
    rouCarryingMinor,
    ruleSetVersion: input.ruleSetVersion
  });
}

export function buildAmortizationSchedule(
  measurement: LeaseMeasurement
): readonly AmortizationLine[] {
  validatePayments(measurement.paymentsMinor);
  validateRate(measurement.periodicRatePpm);
  const lines: AmortizationLine[] = [];
  let opening = measurement.liabilityInitialMinor;
  for (let index = 0; index < measurement.paymentsMinor.length; index += 1) {
    const payment = measurement.paymentsMinor[index]!;
    const finalPeriod = index === measurement.paymentsMinor.length - 1;
    let interest = roundDividePositive(
      opening * measurement.periodicRatePpm,
      RATE_SCALE
    );
    let closing = opening + interest - payment;
    if (finalPeriod) {
      const finalInterest = payment - opening;
      if (finalInterest < 0n) {
        throw new LeaseRuleError(
          "LEASE_SCHEDULE_NOT_SETTLED",
          "Final payment cannot settle the measured lease liability"
        );
      }
      interest = finalInterest;
      closing = 0n;
    } else if (closing < 0n) {
      throw new LeaseRuleError(
        "LEASE_PAYMENT_EXCEEDS_LIABILITY",
        "A lease payment exceeds the opening liability before the final period"
      );
    }
    lines.push(Object.freeze({
      period: index + 1,
      openingLiabilityMinor: opening,
      interestMinor: interest,
      paymentMinor: payment,
      closingLiabilityMinor: closing
    }));
    opening = closing;
  }
  return Object.freeze(lines);
}

export function remeasureLease(
  previous: LeaseMeasurement,
  paymentsMinor: readonly bigint[],
  periodicRatePpm: bigint,
  ruleSetVersion: string,
  currentRouCarryingMinor: bigint
): LeaseRemeasurement {
  requireNonNegative(
    currentRouCarryingMinor,
    "LEASE_ROU_CARRYING_NEGATIVE",
    "Current right-of-use carrying amount cannot be negative"
  );
  const measurement = measureLease({
    tenantId: previous.tenantId,
    legalEntityId: previous.legalEntityId,
    ...(previous.branchId ? { branchId: previous.branchId } : {}),
    currency: previous.currency,
    paymentsMinor,
    periodicRatePpm,
    ruleSetVersion
  });
  const liabilityAdjustmentMinor =
    measurement.liabilityInitialMinor - previous.liabilityInitialMinor;
  const remeasuredRouCarryingMinor =
    currentRouCarryingMinor + liabilityAdjustmentMinor;
  if (remeasuredRouCarryingMinor < 0n) {
    throw new LeaseRuleError(
      "LEASE_REMEASURED_ROU_NEGATIVE",
      "Liability reduction cannot make the right-of-use carrying amount negative"
    );
  }
  return Object.freeze({
    tenantId: previous.tenantId,
    legalEntityId: previous.legalEntityId,
    ...(previous.branchId ? { branchId: previous.branchId } : {}),
    currency: previous.currency,
    paymentsMinor: measurement.paymentsMinor,
    periodicRatePpm,
    ruleSetVersion,
    previousLiabilityMinor: previous.liabilityInitialMinor,
    remeasuredLiabilityMinor: measurement.liabilityInitialMinor,
    liabilityAdjustmentMinor,
    previousRouCarryingMinor: currentRouCarryingMinor,
    remeasuredRouCarryingMinor,
    rouAdjustmentMinor: liabilityAdjustmentMinor
  });
}
