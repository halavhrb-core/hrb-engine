export type GoodsClass = "general" | "perishable" | "pharma" | "high_value";
export type GuaranteeTier =
  | "T1_LIABILITY_ONLY"
  | "T2_AUTO_DECLARE"
  | "T3_DECLARE_PLUS"
  | "T4_BEYOND_POLICY";
export type GuaranteeInstrumentKind =
  | "open_cargo_policy"
  | "per_shipment_certificate"
  | "bank_guarantee";
export type SignatureLevel = "simple" | "advanced" | "qualified";
export type GuaranteeApprovalRole = "tenant_admin" | "finance_manager";

export interface GuaranteeRuleSet {
  readonly version: string;
  readonly effectiveOn: string;
  readonly approvedBy: string;
  readonly currency: string;
  readonly policyLimitMinor: bigint;
  readonly tier2FromMinor: bigint;
  readonly tier3FromMinor: bigint;
  readonly elevatedGoods: readonly GoodsClass[];
  readonly premiumRatePpmByGoods: Readonly<Partial<Record<GoodsClass, bigint>>>;
  readonly domesticRouteFactorPpm: bigint;
  readonly crossBorderRouteFactorPpm?: bigint;
  readonly telematicsDiscountPpm: bigint;
}

export interface GuaranteeInstrument {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId: string;
  readonly kind: GuaranteeInstrumentKind;
  readonly reference: string;
  readonly currency: string;
  readonly issuerApproved: boolean;
  readonly coverageLimitMinor: bigint;
  readonly validFrom: string;
  readonly validTo: string;
  readonly coveredGoods: readonly GoodsClass[];
  readonly coversCrossBorder: boolean;
  readonly reeferBreakdownClause: boolean;
}

export interface GuaranteeApproval {
  readonly actorId: string;
  readonly role: GuaranteeApprovalRole;
}

export interface GuaranteeEvaluationInput {
  readonly shipmentReference: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId: string;
  readonly shipDate: string;
  readonly declaredValueMinor: bigint;
  readonly currency: string;
  readonly goodsClass: GoodsClass;
  readonly crossBorder: boolean;
  readonly reeferRequired: boolean;
  readonly signatureLevel: SignatureLevel;
  readonly telematicsActive: boolean;
  readonly sensorCheckPassed?: boolean;
  readonly electronicSealVerified?: boolean;
  readonly evaluatedByActorId: string;
  readonly approvals: readonly GuaranteeApproval[];
  readonly instruments: readonly GuaranteeInstrument[];
}

export interface GuaranteeRequirements {
  readonly tier: GuaranteeTier;
  readonly minimumSignature: SignatureLevel;
  readonly baseCoverageKinds: readonly GuaranteeInstrumentKind[];
  readonly baseCoverageMinor: bigint;
  readonly excessCoverageMinor: bigint;
  readonly sensorCheckRequired: boolean;
  readonly electronicSealRequired: boolean;
  readonly dualApprovalRequired: boolean;
}

export const guaranteeReasonCodes = [
  "RULE_CURRENCY_MISMATCH",
  "BASE_INSTRUMENT_REQUIRED",
  "EXCESS_INSTRUMENT_REQUIRED",
  "INSTRUMENT_SCOPE_MISMATCH",
  "INSTRUMENT_CURRENCY_MISMATCH",
  "INSTRUMENT_ISSUER_NOT_APPROVED",
  "INSTRUMENT_COVERAGE_INSUFFICIENT",
  "INSTRUMENT_NOT_EFFECTIVE",
  "INSTRUMENT_GOODS_NOT_COVERED",
  "INSTRUMENT_CROSS_BORDER_NOT_COVERED",
  "INSTRUMENT_REEFER_NOT_COVERED",
  "SIGNATURE_LEVEL_INSUFFICIENT",
  "SENSOR_CHECK_REQUIRED",
  "ELECTRONIC_SEAL_REQUIRED",
  "DUAL_APPROVAL_REQUIRED",
  "DUAL_APPROVAL_ACTORS_MUST_DIFFER",
  "EVALUATOR_APPROVAL_PROHIBITED"
] as const;

export type GuaranteeReasonCode = typeof guaranteeReasonCodes[number];

export interface GuaranteeDecision {
  readonly shipmentReference: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId: string;
  readonly shipDate: string;
  readonly declaredValueMinor: bigint;
  readonly currency: string;
  readonly goodsClass: GoodsClass;
  readonly crossBorder: boolean;
  readonly reeferRequired: boolean;
  readonly ruleSetVersion: string;
  readonly requirements: GuaranteeRequirements;
  readonly instrumentIds: readonly string[];
  readonly approved: boolean;
  readonly reasonCodes: readonly GuaranteeReasonCode[];
  readonly premiumEstimateMinor: bigint | null;
}

export interface BordereauInput {
  readonly decision: GuaranteeDecision;
  readonly manifestReference: string;
  readonly originCode: string;
  readonly destinationCode: string;
  readonly vehicleReference: string;
}

export interface BordereauRow {
  readonly manifestReference: string;
  readonly shipmentReference: string;
  readonly shipDate: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId: string;
  readonly insuredValueMinor: bigint;
  readonly currency: string;
  readonly goodsClass: GoodsClass;
  readonly tier: GuaranteeTier;
  readonly ruleSetVersion: string;
  readonly instrumentIds: readonly string[];
  readonly route: string;
  readonly vehicleReference: string;
}

export class GuaranteeRuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "GuaranteeRuleError";
  }
}

const GOODS_CLASSES = new Set<GoodsClass>([
  "general",
  "perishable",
  "pharma",
  "high_value"
]);
const INSTRUMENT_KINDS = new Set<GuaranteeInstrumentKind>([
  "open_cargo_policy",
  "per_shipment_certificate",
  "bank_guarantee"
]);
const SIGNATURE_LEVELS: readonly SignatureLevel[] = [
  "simple",
  "advanced",
  "qualified"
];
const APPROVAL_ROLES = new Set<GuaranteeApprovalRole>([
  "tenant_admin",
  "finance_manager"
]);
const RATE_SCALE = 1_000_000n;
const MAX_FACTOR_PPM = 10_000_000n;
const reasonOrder = new Map<GuaranteeReasonCode, number>(
  guaranteeReasonCodes.map((code, index) => [code, index])
);

function requireText(value: string, code: string, message: string): void {
  if (value.trim().length === 0) throw new GuaranteeRuleError(code, message);
}

function assertCurrency(value: string, code: string): void {
  if (!/^[A-Z]{3}$/.test(value)) {
    throw new GuaranteeRuleError(code, "Currency must be an uppercase three-letter code");
  }
}

function assertBoolean(value: unknown, code: string, message: string): void {
  if (typeof value !== "boolean") {
    throw new GuaranteeRuleError(code, message);
  }
}

function assertIsoDate(value: string, code: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new GuaranteeRuleError(code, "Date must use YYYY-MM-DD");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new GuaranteeRuleError(code, "Date is not a valid calendar date");
  }
}

function assertRate(value: bigint, code: string, maximum: bigint): void {
  if (value < 0n || value > maximum) {
    throw new GuaranteeRuleError(code, "Configured rate or factor is outside the reviewed range");
  }
}

function assertGoodsClass(value: GoodsClass, code: string): void {
  if (!GOODS_CLASSES.has(value)) {
    throw new GuaranteeRuleError(code, "Goods class is not supported");
  }
}

function roundDivideNonNegative(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INTERNAL_ROUNDING_INPUT",
      "Guarantee rounding requires non-negative values"
    );
  }
  return (numerator + denominator / 2n) / denominator;
}

function sortedReasons(reasons: ReadonlySet<GuaranteeReasonCode>): readonly GuaranteeReasonCode[] {
  return Object.freeze(
    [...reasons].sort(
      (left, right) => (reasonOrder.get(left) ?? 0) - (reasonOrder.get(right) ?? 0)
    )
  );
}

export function assertGuaranteeRuleSet(rules: GuaranteeRuleSet): void {
  requireText(rules.version, "GUARANTEE_RULE_VERSION_REQUIRED", "Rule-set version is required");
  requireText(
    rules.approvedBy,
    "GUARANTEE_RULE_APPROVER_REQUIRED",
    "Rule set must have a human approver"
  );
  assertIsoDate(rules.effectiveOn, "GUARANTEE_RULE_DATE_INVALID");
  assertCurrency(rules.currency, "GUARANTEE_RULE_CURRENCY_INVALID");
  if (
    rules.tier2FromMinor <= 0n ||
    rules.tier3FromMinor <= rules.tier2FromMinor ||
    rules.policyLimitMinor < rules.tier3FromMinor
  ) {
    throw new GuaranteeRuleError(
      "GUARANTEE_THRESHOLDS_INVALID",
      "Guarantee thresholds must increase and remain within the policy limit"
    );
  }
  if (!Array.isArray(rules.elevatedGoods)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_ELEVATED_GOODS_INVALID",
      "Elevated goods must be an array"
    );
  }
  if (
    typeof rules.premiumRatePpmByGoods !== "object" ||
    rules.premiumRatePpmByGoods === null ||
    Array.isArray(rules.premiumRatePpmByGoods)
  ) {
    throw new GuaranteeRuleError(
      "GUARANTEE_PREMIUM_RATE_INVALID",
      "Premium rates must be a goods-to-rate object"
    );
  }
  const elevated = new Set<GoodsClass>();
  for (const goods of rules.elevatedGoods) {
    assertGoodsClass(goods, "GUARANTEE_ELEVATED_GOODS_INVALID");
    if (elevated.has(goods)) {
      throw new GuaranteeRuleError(
        "GUARANTEE_ELEVATED_GOODS_DUPLICATE",
        "Elevated goods must not contain duplicates"
      );
    }
    elevated.add(goods);
  }
  for (const [goods, rate] of Object.entries(rules.premiumRatePpmByGoods)) {
    assertGoodsClass(goods as GoodsClass, "GUARANTEE_PREMIUM_GOODS_INVALID");
    if (typeof rate !== "bigint") {
      throw new GuaranteeRuleError(
        "GUARANTEE_PREMIUM_RATE_INVALID",
        "Premium rates must use integer parts per million"
      );
    }
    assertRate(rate, "GUARANTEE_PREMIUM_RATE_INVALID", RATE_SCALE);
  }
  assertRate(
    rules.domesticRouteFactorPpm,
    "GUARANTEE_DOMESTIC_FACTOR_INVALID",
    MAX_FACTOR_PPM
  );
  if (rules.domesticRouteFactorPpm === 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_DOMESTIC_FACTOR_INVALID",
      "Domestic route factor must be positive"
    );
  }
  if (rules.crossBorderRouteFactorPpm !== undefined) {
    assertRate(
      rules.crossBorderRouteFactorPpm,
      "GUARANTEE_CROSS_BORDER_FACTOR_INVALID",
      MAX_FACTOR_PPM
    );
    if (rules.crossBorderRouteFactorPpm === 0n) {
      throw new GuaranteeRuleError(
        "GUARANTEE_CROSS_BORDER_FACTOR_INVALID",
        "Cross-border route factor must be positive"
      );
    }
  }
  assertRate(
    rules.telematicsDiscountPpm,
    "GUARANTEE_TELEMATICS_DISCOUNT_INVALID",
    RATE_SCALE
  );
}

function assertInstrument(instrument: GuaranteeInstrument): void {
  requireText(instrument.id, "GUARANTEE_INSTRUMENT_ID_REQUIRED", "Instrument id is required");
  requireText(
    instrument.tenantId,
    "GUARANTEE_INSTRUMENT_TENANT_REQUIRED",
    "Instrument tenant is required"
  );
  requireText(
    instrument.legalEntityId,
    "GUARANTEE_INSTRUMENT_ENTITY_REQUIRED",
    "Instrument legal entity is required"
  );
  requireText(
    instrument.branchId,
    "GUARANTEE_INSTRUMENT_BRANCH_REQUIRED",
    "Instrument branch is required"
  );
  requireText(
    instrument.reference,
    "GUARANTEE_INSTRUMENT_REFERENCE_REQUIRED",
    "Instrument reference is required"
  );
  if (!INSTRUMENT_KINDS.has(instrument.kind)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INSTRUMENT_KIND_INVALID",
      "Instrument kind is not supported"
    );
  }
  assertCurrency(instrument.currency, "GUARANTEE_INSTRUMENT_CURRENCY_INVALID");
  if (instrument.coverageLimitMinor <= 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INSTRUMENT_LIMIT_INVALID",
      "Instrument coverage limit must be positive"
    );
  }
  assertIsoDate(instrument.validFrom, "GUARANTEE_INSTRUMENT_DATE_INVALID");
  assertIsoDate(instrument.validTo, "GUARANTEE_INSTRUMENT_DATE_INVALID");
  if (instrument.validFrom > instrument.validTo) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INSTRUMENT_DATE_RANGE_INVALID",
      "Instrument validity range is reversed"
    );
  }
  assertBoolean(
    instrument.issuerApproved,
    "GUARANTEE_INSTRUMENT_ISSUER_STATUS_INVALID",
    "Instrument issuer approval must be boolean"
  );
  assertBoolean(
    instrument.coversCrossBorder,
    "GUARANTEE_INSTRUMENT_ROUTE_STATUS_INVALID",
    "Instrument cross-border coverage must be boolean"
  );
  assertBoolean(
    instrument.reeferBreakdownClause,
    "GUARANTEE_INSTRUMENT_REEFER_STATUS_INVALID",
    "Instrument reefer coverage must be boolean"
  );
  if (!Array.isArray(instrument.coveredGoods)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INSTRUMENT_GOODS_INVALID",
      "Instrument goods coverage must be an array"
    );
  }
  const covered = new Set<GoodsClass>();
  for (const goods of instrument.coveredGoods) {
    assertGoodsClass(goods, "GUARANTEE_INSTRUMENT_GOODS_INVALID");
    if (covered.has(goods)) {
      throw new GuaranteeRuleError(
        "GUARANTEE_INSTRUMENT_GOODS_DUPLICATE",
        "Instrument goods coverage must not contain duplicates"
      );
    }
    covered.add(goods);
  }
}

function assertEvaluationInput(input: GuaranteeEvaluationInput): void {
  requireText(
    input.shipmentReference,
    "GUARANTEE_SHIPMENT_REFERENCE_REQUIRED",
    "Shipment reference is required"
  );
  requireText(input.tenantId, "GUARANTEE_TENANT_REQUIRED", "Shipment tenant is required");
  requireText(
    input.legalEntityId,
    "GUARANTEE_ENTITY_REQUIRED",
    "Shipment legal entity is required"
  );
  requireText(input.branchId, "GUARANTEE_BRANCH_REQUIRED", "Shipment branch is required");
  requireText(
    input.evaluatedByActorId,
    "GUARANTEE_EVALUATOR_REQUIRED",
    "Evaluation actor is required"
  );
  assertIsoDate(input.shipDate, "GUARANTEE_SHIP_DATE_INVALID");
  assertCurrency(input.currency, "GUARANTEE_CURRENCY_INVALID");
  assertGoodsClass(input.goodsClass, "GUARANTEE_GOODS_INVALID");
  if (input.declaredValueMinor <= 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_DECLARED_VALUE_INVALID",
      "Declared shipment value must be positive"
    );
  }
  if (!SIGNATURE_LEVELS.includes(input.signatureLevel)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_SIGNATURE_INVALID",
      "Signature level is not supported"
    );
  }
  assertBoolean(
    input.crossBorder,
    "GUARANTEE_CROSS_BORDER_INVALID",
    "Cross-border flag must be boolean"
  );
  assertBoolean(
    input.reeferRequired,
    "GUARANTEE_REEFER_REQUIRED_INVALID",
    "Reefer requirement must be boolean"
  );
  assertBoolean(
    input.telematicsActive,
    "GUARANTEE_TELEMATICS_INVALID",
    "Telematics flag must be boolean"
  );
  if (input.sensorCheckPassed !== undefined) {
    assertBoolean(
      input.sensorCheckPassed,
      "GUARANTEE_SENSOR_STATUS_INVALID",
      "Sensor status must be boolean"
    );
  }
  if (input.electronicSealVerified !== undefined) {
    assertBoolean(
      input.electronicSealVerified,
      "GUARANTEE_SEAL_STATUS_INVALID",
      "Electronic seal status must be boolean"
    );
  }
  if (!Array.isArray(input.approvals)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_APPROVALS_INVALID",
      "Guarantee approvals must be an array"
    );
  }
  const approvalRoles = new Set<GuaranteeApprovalRole>();
  for (const approval of input.approvals) {
    requireText(
      approval.actorId,
      "GUARANTEE_APPROVAL_ACTOR_REQUIRED",
      "Guarantee approval actor is required"
    );
    if (!APPROVAL_ROLES.has(approval.role)) {
      throw new GuaranteeRuleError(
        "GUARANTEE_APPROVAL_ROLE_INVALID",
        "Guarantee approval role is not supported"
      );
    }
    if (approvalRoles.has(approval.role)) {
      throw new GuaranteeRuleError(
        "GUARANTEE_APPROVAL_ROLE_DUPLICATE",
        "Each guarantee approval role may appear once"
      );
    }
    approvalRoles.add(approval.role);
  }
  if (!Array.isArray(input.instruments)) {
    throw new GuaranteeRuleError(
      "GUARANTEE_INSTRUMENTS_INVALID",
      "Guarantee instruments must be an array"
    );
  }
  const instrumentIds = new Set<string>();
  for (const instrument of input.instruments) {
    assertInstrument(instrument);
    if (instrumentIds.has(instrument.id)) {
      throw new GuaranteeRuleError(
        "GUARANTEE_INSTRUMENT_ID_DUPLICATE",
        "Instrument ids must be unique"
      );
    }
    instrumentIds.add(instrument.id);
  }
}

export function resolveGuaranteeRequirements(
  declaredValueMinor: bigint,
  goodsClass: GoodsClass,
  rules: GuaranteeRuleSet
): GuaranteeRequirements {
  assertGuaranteeRuleSet(rules);
  assertGoodsClass(goodsClass, "GUARANTEE_GOODS_INVALID");
  if (declaredValueMinor <= 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_DECLARED_VALUE_INVALID",
      "Declared shipment value must be positive"
    );
  }

  let requirements: GuaranteeRequirements;
  if (declaredValueMinor > rules.policyLimitMinor) {
    requirements = {
      tier: "T4_BEYOND_POLICY",
      minimumSignature: "qualified",
      baseCoverageKinds: ["open_cargo_policy", "per_shipment_certificate"],
      baseCoverageMinor: rules.policyLimitMinor,
      excessCoverageMinor: declaredValueMinor - rules.policyLimitMinor,
      sensorCheckRequired: true,
      electronicSealRequired: true,
      dualApprovalRequired: true
    };
  } else if (
    declaredValueMinor >= rules.tier3FromMinor ||
    rules.elevatedGoods.includes(goodsClass)
  ) {
    requirements = {
      tier: "T3_DECLARE_PLUS",
      minimumSignature: "advanced",
      baseCoverageKinds: ["open_cargo_policy", "per_shipment_certificate"],
      baseCoverageMinor: declaredValueMinor,
      excessCoverageMinor: 0n,
      sensorCheckRequired: true,
      electronicSealRequired: true,
      dualApprovalRequired: false
    };
  } else if (declaredValueMinor >= rules.tier2FromMinor) {
    requirements = {
      tier: "T2_AUTO_DECLARE",
      minimumSignature: "simple",
      baseCoverageKinds: ["open_cargo_policy"],
      baseCoverageMinor: declaredValueMinor,
      excessCoverageMinor: 0n,
      sensorCheckRequired: false,
      electronicSealRequired: false,
      dualApprovalRequired: false
    };
  } else {
    requirements = {
      tier: "T1_LIABILITY_ONLY",
      minimumSignature: "simple",
      baseCoverageKinds: [],
      baseCoverageMinor: 0n,
      excessCoverageMinor: 0n,
      sensorCheckRequired: false,
      electronicSealRequired: false,
      dualApprovalRequired: false
    };
  }

  return Object.freeze({
    ...requirements,
    baseCoverageKinds: Object.freeze([...requirements.baseCoverageKinds])
  });
}

interface CoverageSlotResult {
  readonly reasons: readonly GuaranteeReasonCode[];
  readonly instrumentId?: string;
}

function validateCoverageSlot(
  input: GuaranteeEvaluationInput,
  kinds: readonly GuaranteeInstrumentKind[],
  minimumCoverageMinor: bigint,
  missingCode: GuaranteeReasonCode,
  insuranceCoverage: boolean
): CoverageSlotResult {
  const candidates = input.instruments
    .filter((instrument) => kinds.includes(instrument.kind))
    .sort((left, right) => left.id.localeCompare(right.id));
  if (candidates.length === 0) return { reasons: [missingCode] };

  const aggregate = new Set<GuaranteeReasonCode>();
  for (const instrument of candidates) {
    const current = new Set<GuaranteeReasonCode>();
    if (
      instrument.tenantId !== input.tenantId ||
      instrument.legalEntityId !== input.legalEntityId ||
      instrument.branchId !== input.branchId
    ) {
      current.add("INSTRUMENT_SCOPE_MISMATCH");
    }
    if (instrument.currency !== input.currency) {
      current.add("INSTRUMENT_CURRENCY_MISMATCH");
    }
    if (!instrument.issuerApproved) {
      current.add("INSTRUMENT_ISSUER_NOT_APPROVED");
    }
    if (instrument.coverageLimitMinor < minimumCoverageMinor) {
      current.add("INSTRUMENT_COVERAGE_INSUFFICIENT");
    }
    if (instrument.validFrom > input.shipDate || instrument.validTo < input.shipDate) {
      current.add("INSTRUMENT_NOT_EFFECTIVE");
    }
    if (insuranceCoverage && !instrument.coveredGoods.includes(input.goodsClass)) {
      current.add("INSTRUMENT_GOODS_NOT_COVERED");
    }
    if (insuranceCoverage && input.crossBorder && !instrument.coversCrossBorder) {
      current.add("INSTRUMENT_CROSS_BORDER_NOT_COVERED");
    }
    if (insuranceCoverage && input.reeferRequired && !instrument.reeferBreakdownClause) {
      current.add("INSTRUMENT_REEFER_NOT_COVERED");
    }
    if (current.size === 0) {
      return { reasons: [], instrumentId: instrument.id };
    }
    for (const reason of current) aggregate.add(reason);
  }
  return { reasons: sortedReasons(aggregate) };
}

export function estimatePremiumMinor(
  input: Pick<
    GuaranteeEvaluationInput,
    "declaredValueMinor" | "currency" | "goodsClass" | "crossBorder" | "telematicsActive"
  >,
  rules: GuaranteeRuleSet
): bigint | null {
  assertGuaranteeRuleSet(rules);
  if (input.declaredValueMinor <= 0n) {
    throw new GuaranteeRuleError(
      "GUARANTEE_DECLARED_VALUE_INVALID",
      "Declared shipment value must be positive"
    );
  }
  assertCurrency(input.currency, "GUARANTEE_CURRENCY_INVALID");
  assertGoodsClass(input.goodsClass, "GUARANTEE_GOODS_INVALID");
  assertBoolean(
    input.crossBorder,
    "GUARANTEE_CROSS_BORDER_INVALID",
    "Cross-border flag must be boolean"
  );
  assertBoolean(
    input.telematicsActive,
    "GUARANTEE_TELEMATICS_INVALID",
    "Telematics flag must be boolean"
  );
  if (input.currency !== rules.currency) return null;
  const rate = rules.premiumRatePpmByGoods[input.goodsClass];
  const routeFactor = input.crossBorder
    ? rules.crossBorderRouteFactorPpm
    : rules.domesticRouteFactorPpm;
  if (rate === undefined || routeFactor === undefined) return null;
  const discountFactor = input.telematicsActive
    ? RATE_SCALE - rules.telematicsDiscountPpm
    : RATE_SCALE;
  return roundDivideNonNegative(
    input.declaredValueMinor * rate * routeFactor * discountFactor,
    RATE_SCALE * RATE_SCALE * RATE_SCALE
  );
}

export function evaluateGuarantee(
  input: GuaranteeEvaluationInput,
  rules: GuaranteeRuleSet
): GuaranteeDecision {
  assertGuaranteeRuleSet(rules);
  assertEvaluationInput(input);
  if (input.shipDate < rules.effectiveOn) {
    throw new GuaranteeRuleError(
      "GUARANTEE_RULE_NOT_EFFECTIVE",
      "Rule set is not effective on the shipment date"
    );
  }

  const requirements = resolveGuaranteeRequirements(
    input.declaredValueMinor,
    input.goodsClass,
    rules
  );
  const reasons = new Set<GuaranteeReasonCode>();
  const instrumentIds: string[] = [];

  if (input.currency !== rules.currency) reasons.add("RULE_CURRENCY_MISMATCH");

  if (requirements.baseCoverageKinds.length > 0) {
    const base = validateCoverageSlot(
      input,
      requirements.baseCoverageKinds,
      requirements.baseCoverageMinor,
      "BASE_INSTRUMENT_REQUIRED",
      true
    );
    for (const reason of base.reasons) reasons.add(reason);
    if (base.instrumentId) instrumentIds.push(base.instrumentId);
  }

  if (requirements.excessCoverageMinor > 0n) {
    const excess = validateCoverageSlot(
      input,
      ["bank_guarantee"],
      requirements.excessCoverageMinor,
      "EXCESS_INSTRUMENT_REQUIRED",
      false
    );
    for (const reason of excess.reasons) reasons.add(reason);
    if (excess.instrumentId) instrumentIds.push(excess.instrumentId);
  }

  if (
    SIGNATURE_LEVELS.indexOf(input.signatureLevel) <
    SIGNATURE_LEVELS.indexOf(requirements.minimumSignature)
  ) {
    reasons.add("SIGNATURE_LEVEL_INSUFFICIENT");
  }
  if (requirements.sensorCheckRequired && input.sensorCheckPassed !== true) {
    reasons.add("SENSOR_CHECK_REQUIRED");
  }
  if (requirements.electronicSealRequired && input.electronicSealVerified !== true) {
    reasons.add("ELECTRONIC_SEAL_REQUIRED");
  }

  if (requirements.dualApprovalRequired) {
    const tenantAdmin = input.approvals.find((item) => item.role === "tenant_admin");
    const financeManager = input.approvals.find((item) => item.role === "finance_manager");
    if (!tenantAdmin || !financeManager) {
      reasons.add("DUAL_APPROVAL_REQUIRED");
    } else {
      if (tenantAdmin.actorId === financeManager.actorId) {
        reasons.add("DUAL_APPROVAL_ACTORS_MUST_DIFFER");
      }
      if (
        tenantAdmin.actorId === input.evaluatedByActorId ||
        financeManager.actorId === input.evaluatedByActorId
      ) {
        reasons.add("EVALUATOR_APPROVAL_PROHIBITED");
      }
    }
  }

  const reasonCodes = sortedReasons(reasons);
  return Object.freeze({
    shipmentReference: input.shipmentReference,
    tenantId: input.tenantId,
    legalEntityId: input.legalEntityId,
    branchId: input.branchId,
    shipDate: input.shipDate,
    declaredValueMinor: input.declaredValueMinor,
    currency: input.currency,
    goodsClass: input.goodsClass,
    crossBorder: input.crossBorder,
    reeferRequired: input.reeferRequired,
    ruleSetVersion: rules.version,
    requirements,
    instrumentIds: Object.freeze([...instrumentIds]),
    approved: reasonCodes.length === 0,
    reasonCodes,
    premiumEstimateMinor: estimatePremiumMinor(input, rules)
  });
}

export function createBordereauRow(input: BordereauInput): BordereauRow {
  if (!input.decision.approved) {
    throw new GuaranteeRuleError(
      "GUARANTEE_DECISION_NOT_APPROVED",
      "A rejected guarantee decision cannot enter a bordereau"
    );
  }
  requireText(
    input.manifestReference,
    "GUARANTEE_MANIFEST_REFERENCE_REQUIRED",
    "Manifest reference is required"
  );
  requireText(input.originCode, "GUARANTEE_ORIGIN_REQUIRED", "Origin code is required");
  requireText(
    input.destinationCode,
    "GUARANTEE_DESTINATION_REQUIRED",
    "Destination code is required"
  );
  requireText(
    input.vehicleReference,
    "GUARANTEE_VEHICLE_REFERENCE_REQUIRED",
    "Vehicle reference is required"
  );
  return Object.freeze({
    manifestReference: input.manifestReference,
    shipmentReference: input.decision.shipmentReference,
    shipDate: input.decision.shipDate,
    tenantId: input.decision.tenantId,
    legalEntityId: input.decision.legalEntityId,
    branchId: input.decision.branchId,
    insuredValueMinor: input.decision.declaredValueMinor,
    currency: input.decision.currency,
    goodsClass: input.decision.goodsClass,
    tier: input.decision.requirements.tier,
    ruleSetVersion: input.decision.ruleSetVersion,
    instrumentIds: Object.freeze([...input.decision.instrumentIds]),
    route: `${input.originCode}->${input.destinationCode}`,
    vehicleReference: input.vehicleReference
  });
}
