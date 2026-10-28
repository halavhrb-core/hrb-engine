export type QuantitySource =
  | "COUNTED"
  | "BARCODE_COUNT"
  | "CALIBRATED_SCALE"
  | "VISUAL_ESTIMATE";

export type ScaleEvidence = {
  deviceRef: string;
  calibrationReceiptRef: string;
  measuredAt: string;
  grossKg: number;
  tareKg: number;
  netKg: number;
};

export type RetailJourneyLine = {
  sku: string;
  unit: "piece" | "box" | "pack" | "kg" | "liter";
  orderedQuantity: number;
  requestedQuantity: number;
  receivedQuantity: number;
  inventoryQuantity: number;
  quantitySource: QuantitySource;
  identityCode?: string;
  cameraEvidenceRef?: string;
  scaleEvidence?: ScaleEvidence;
};

export type SyntheticRetailValueJourney = {
  contractVersion: "hrb.sector-value-proof.v1";
  sector: "RETAIL";
  synthetic: true;
  tenantRef: string;
  orderRef: string;
  purchaseRequestRef: string;
  goodsReceiptRef: string;
  inventoryMovementRef: string;
  receiverRef: string;
  supplierInvoiceRef: string;
  idempotencyKey: string;
  inventoryApplied: boolean;
  lines: RetailJourneyLine[];
};

export type RetailValueProof = {
  status: "PROVED_SYNTHETIC" | "PENDING_INVENTORY";
  sector: "RETAIL";
  stages: readonly ["ORDER", "PURCHASE", "RECEIPT", "INVENTORY"];
  authoritativeQuantityLines: number;
  cameraEvidenceLines: number;
  codeIdentityLines: number;
  visualEstimateAcceptedAsFinal: false;
  externalPayment: false;
  customerDataWritten: false;
};

export type ManufacturingMaterialLine = {
  sku: string;
  lotRef: string;
  unit: "piece" | "box" | "pack" | "kg";
  plannedQuantity: number;
  issuedQuantity: number;
  quantitySource: QuantitySource;
  identityCode?: string;
  scaleEvidence?: ScaleEvidence;
};

export type ManufacturingOutputLine = {
  sku: string;
  batchRef: string;
  unit: "piece" | "box" | "pack" | "kg";
  plannedQuantity: number;
  goodQuantity: number;
  rejectedQuantity: number;
  quantitySource: QuantitySource;
  inventoryQuantity: number;
  identityCode?: string;
  scaleEvidence?: ScaleEvidence;
  rejectDispositionRef?: string;
};

export type SyntheticManufacturingValueJourney = {
  contractVersion: "hrb.sector-value-proof.v1";
  sector: "MANUFACTURING";
  synthetic: true;
  tenantRef: string;
  factoryRef: string;
  productionOrderRef: string;
  materialIssueRef: string;
  productionBatchRef: string;
  billOfMaterialsRef: string;
  issuedByRef: string;
  qualityReleaseRef: string;
  outputInventoryMovementRef: string;
  idempotencyKey: string;
  qualityApproved: boolean;
  inventoryApplied: boolean;
  materials: ManufacturingMaterialLine[];
  outputs: ManufacturingOutputLine[];
};

export type ManufacturingValueProof = {
  status: "PROVED_SYNTHETIC" | "PENDING_QUALITY" | "PENDING_INVENTORY";
  sector: "MANUFACTURING";
  stages: readonly ["MATERIAL_ISSUE", "PRODUCTION_BATCH", "QUALITY_RELEASE", "FINISHED_INVENTORY"];
  authoritativeMaterialLines: number;
  authoritativeOutputLines: number;
  rejectedOutputLines: number;
  visualEstimateAcceptedAsFinal: false;
  accountingPosted: false;
  externalPayment: false;
  customerDataWritten: false;
};

export class SectorValueProofError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function requiredRef(value: unknown, code: string): asserts value is string {
  if (
    typeof value !== "string" ||
    value.trim().length < 3 ||
    value.length > 190 ||
    value !== value.trim() ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new SectorValueProofError(code);
  }
}

function positive(value: number, code: string) {
  if (!Number.isFinite(value) || value <= 0) throw new SectorValueProofError(code);
}

function nonNegative(value: number, code: string) {
  if (!Number.isFinite(value) || value < 0) throw new SectorValueProofError(code);
}

function strictBoolean(value: unknown, code: string): asserts value is boolean {
  if (value !== true && value !== false) throw new SectorValueProofError(code);
}

function allowedUnit(value: unknown, allowed: readonly string[], code: string): asserts value is string {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new SectorValueProofError(code);
  }
}

function validateScaleMeasuredAt(value: unknown) {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
  ) {
    throw new SectorValueProofError("SCALE_TIMESTAMP_INVALID");
  }
  const measuredAtMs = Date.parse(value);
  const canonical = value.includes(".") ? value : value.replace("Z", ".000Z");
  if (
    !Number.isFinite(measuredAtMs) ||
    new Date(measuredAtMs).toISOString() !== canonical
  ) {
    throw new SectorValueProofError("SCALE_TIMESTAMP_INVALID");
  }
  if (measuredAtMs > Date.now() + 5 * 60 * 1000) {
    throw new SectorValueProofError("SCALE_TIMESTAMP_IN_FUTURE");
  }
}

function validateScale(unit: string, quantity: number, evidence: ScaleEvidence | undefined) {
  if (!evidence || unit !== "kg") {
    throw new SectorValueProofError("CALIBRATED_SCALE_EVIDENCE_REQUIRED");
  }
  requiredRef(evidence.deviceRef, "SCALE_DEVICE_REQUIRED");
  requiredRef(evidence.calibrationReceiptRef, "SCALE_CALIBRATION_RECEIPT_REQUIRED");
  validateScaleMeasuredAt(evidence.measuredAt);
  positive(evidence.grossKg, "SCALE_GROSS_INVALID");
  if (!Number.isFinite(evidence.tareKg) || evidence.tareKg < 0 || evidence.tareKg >= evidence.grossKg) {
    throw new SectorValueProofError("SCALE_TARE_INVALID");
  }
  positive(evidence.netKg, "SCALE_NET_INVALID");
  const calculatedNet = evidence.grossKg - evidence.tareKg;
  if (Math.abs(calculatedNet - evidence.netKg) > 0.001 || Math.abs(evidence.netKg - quantity) > 0.001) {
    throw new SectorValueProofError("SCALE_NET_QUANTITY_MISMATCH");
  }
}

function validateAuthoritativeQuantity(
  source: QuantitySource,
  unit: string,
  quantity: number,
  identityCode: string | undefined,
  scaleEvidence: ScaleEvidence | undefined,
) {
  if (source === "VISUAL_ESTIMATE") {
    throw new SectorValueProofError("VISUAL_ESTIMATE_NOT_FINAL_QUANTITY");
  }
  if (source === "CALIBRATED_SCALE") {
    validateScale(unit, quantity, scaleEvidence);
    return;
  }
  if (source === "BARCODE_COUNT") {
    requiredRef(identityCode, "BARCODE_IDENTITY_REQUIRED");
  } else if (source !== "COUNTED") {
    throw new SectorValueProofError("QUANTITY_SOURCE_INVALID");
  }
  if (!Number.isInteger(quantity)) throw new SectorValueProofError("COUNTED_QUANTITY_MUST_BE_INTEGER");
}

export function proveSyntheticRetailJourney(
  contextTenantRef: string,
  journey: SyntheticRetailValueJourney,
): RetailValueProof {
  if (journey.contractVersion !== "hrb.sector-value-proof.v1" || journey.sector !== "RETAIL" || journey.synthetic !== true) {
    throw new SectorValueProofError("INVALID_SYNTHETIC_CONTRACT");
  }
  requiredRef(contextTenantRef, "TENANT_CONTEXT_REQUIRED");
  if (journey.tenantRef !== contextTenantRef) throw new SectorValueProofError("TENANT_SCOPE_MISMATCH");
  for (const [value, code] of [
    [journey.orderRef, "ORDER_REF_REQUIRED"],
    [journey.purchaseRequestRef, "PURCHASE_REF_REQUIRED"],
    [journey.goodsReceiptRef, "RECEIPT_REF_REQUIRED"],
    [journey.inventoryMovementRef, "INVENTORY_REF_REQUIRED"],
    [journey.receiverRef, "RECEIVER_REF_REQUIRED"],
    [journey.supplierInvoiceRef, "SUPPLIER_INVOICE_REQUIRED"],
    [journey.idempotencyKey, "IDEMPOTENCY_KEY_REQUIRED"],
  ] as const) requiredRef(value, code);
  strictBoolean(journey.inventoryApplied, "INVENTORY_APPLIED_INVALID");
  if (!Array.isArray(journey.lines) || journey.lines.length < 1 || journey.lines.length > 200) {
    throw new SectorValueProofError("LINES_REQUIRED");
  }
  const skus = new Set<string>();
  let cameraEvidenceLines = 0;
  let codeIdentityLines = 0;
  for (const line of journey.lines) {
    requiredRef(line.sku, "SKU_REQUIRED");
    allowedUnit(line.unit, ["piece", "box", "pack", "kg", "liter"], "UNIT_INVALID");
    if (skus.has(line.sku)) throw new SectorValueProofError("DUPLICATE_SKU");
    skus.add(line.sku);
    positive(line.orderedQuantity, "ORDERED_QUANTITY_INVALID");
    positive(line.requestedQuantity, "REQUESTED_QUANTITY_INVALID");
    positive(line.receivedQuantity, "RECEIVED_QUANTITY_INVALID");
    if (line.requestedQuantity > line.orderedQuantity || line.receivedQuantity > line.requestedQuantity) {
      throw new SectorValueProofError("RECEIPT_EXCEEDS_UPSTREAM_QUANTITY");
    }
    if (line.cameraEvidenceRef) {
      requiredRef(line.cameraEvidenceRef, "CAMERA_EVIDENCE_INVALID");
      cameraEvidenceLines += 1;
    }
    if (line.identityCode) {
      requiredRef(line.identityCode, "IDENTITY_CODE_INVALID");
      codeIdentityLines += 1;
    }
    if (line.quantitySource === "VISUAL_ESTIMATE") {
      if (journey.inventoryApplied) throw new SectorValueProofError("VISUAL_ESTIMATE_NOT_FINAL_QUANTITY");
    } else if (line.quantitySource === "CALIBRATED_SCALE") {
      validateScale(line.unit, line.receivedQuantity, line.scaleEvidence);
    } else if (line.quantitySource === "BARCODE_COUNT") {
      requiredRef(line.identityCode, "BARCODE_IDENTITY_REQUIRED");
      if (!Number.isInteger(line.receivedQuantity)) throw new SectorValueProofError("BARCODE_COUNT_MUST_BE_INTEGER");
    } else if (line.quantitySource === "COUNTED") {
      if (!Number.isInteger(line.receivedQuantity)) throw new SectorValueProofError("COUNTED_QUANTITY_MUST_BE_INTEGER");
    } else {
      throw new SectorValueProofError("QUANTITY_SOURCE_INVALID");
    }
    if (journey.inventoryApplied) {
      positive(line.inventoryQuantity, "INVENTORY_QUANTITY_INVALID");
      if (Math.abs(line.inventoryQuantity - line.receivedQuantity) > 0.001) {
        throw new SectorValueProofError("INVENTORY_QUANTITY_MISMATCH");
      }
    }
    if (!journey.inventoryApplied && line.inventoryQuantity !== 0) {
      throw new SectorValueProofError("INVENTORY_NOT_APPLIED_MUST_BE_ZERO");
    }
  }
  return {
    status: journey.inventoryApplied ? "PROVED_SYNTHETIC" : "PENDING_INVENTORY",
    sector: "RETAIL",
    stages: ["ORDER", "PURCHASE", "RECEIPT", "INVENTORY"],
    authoritativeQuantityLines: journey.lines.filter(line => line.quantitySource !== "VISUAL_ESTIMATE").length,
    cameraEvidenceLines,
    codeIdentityLines,
    visualEstimateAcceptedAsFinal: false,
    externalPayment: false,
    customerDataWritten: false,
  };
}

export function proveSyntheticManufacturingJourney(
  contextTenantRef: string,
  journey: SyntheticManufacturingValueJourney,
): ManufacturingValueProof {
  if (journey.contractVersion !== "hrb.sector-value-proof.v1" || journey.sector !== "MANUFACTURING" || journey.synthetic !== true) {
    throw new SectorValueProofError("INVALID_SYNTHETIC_CONTRACT");
  }
  requiredRef(contextTenantRef, "TENANT_CONTEXT_REQUIRED");
  if (journey.tenantRef !== contextTenantRef) throw new SectorValueProofError("TENANT_SCOPE_MISMATCH");
  for (const [value, code] of [
    [journey.factoryRef, "FACTORY_REF_REQUIRED"],
    [journey.productionOrderRef, "PRODUCTION_ORDER_REF_REQUIRED"],
    [journey.materialIssueRef, "MATERIAL_ISSUE_REF_REQUIRED"],
    [journey.productionBatchRef, "PRODUCTION_BATCH_REF_REQUIRED"],
    [journey.billOfMaterialsRef, "BOM_REF_REQUIRED"],
    [journey.issuedByRef, "ISSUED_BY_REF_REQUIRED"],
    [journey.qualityReleaseRef, "QUALITY_RELEASE_REF_REQUIRED"],
    [journey.outputInventoryMovementRef, "OUTPUT_INVENTORY_REF_REQUIRED"],
    [journey.idempotencyKey, "IDEMPOTENCY_KEY_REQUIRED"],
  ] as const) requiredRef(value, code);
  strictBoolean(journey.qualityApproved, "QUALITY_APPROVED_INVALID");
  strictBoolean(journey.inventoryApplied, "INVENTORY_APPLIED_INVALID");
  if (!Array.isArray(journey.materials) || journey.materials.length < 1 || journey.materials.length > 200) {
    throw new SectorValueProofError("MATERIAL_LINES_REQUIRED");
  }
  if (!Array.isArray(journey.outputs) || journey.outputs.length < 1 || journey.outputs.length > 200) {
    throw new SectorValueProofError("OUTPUT_LINES_REQUIRED");
  }

  const materialLots = new Set<string>();
  for (const line of journey.materials) {
    requiredRef(line.sku, "MATERIAL_SKU_REQUIRED");
    requiredRef(line.lotRef, "MATERIAL_LOT_REQUIRED");
    allowedUnit(line.unit, ["piece", "box", "pack", "kg"], "MATERIAL_UNIT_INVALID");
    const lotKey = `${line.sku}\u0000${line.lotRef}`;
    if (materialLots.has(lotKey)) throw new SectorValueProofError("DUPLICATE_MATERIAL_LOT");
    materialLots.add(lotKey);
    positive(line.plannedQuantity, "MATERIAL_PLAN_INVALID");
    positive(line.issuedQuantity, "MATERIAL_ISSUE_INVALID");
    if (line.issuedQuantity > line.plannedQuantity) throw new SectorValueProofError("MATERIAL_ISSUE_EXCEEDS_PLAN");
    validateAuthoritativeQuantity(
      line.quantitySource,
      line.unit,
      line.issuedQuantity,
      line.identityCode,
      line.scaleEvidence,
    );
  }

  const outputBatches = new Set<string>();
  let rejectedOutputLines = 0;
  for (const line of journey.outputs) {
    requiredRef(line.sku, "OUTPUT_SKU_REQUIRED");
    requiredRef(line.batchRef, "OUTPUT_BATCH_REQUIRED");
    allowedUnit(line.unit, ["piece", "box", "pack", "kg"], "OUTPUT_UNIT_INVALID");
    const batchKey = `${line.sku}\u0000${line.batchRef}`;
    if (outputBatches.has(batchKey)) throw new SectorValueProofError("DUPLICATE_OUTPUT_BATCH");
    outputBatches.add(batchKey);
    positive(line.plannedQuantity, "OUTPUT_PLAN_INVALID");
    positive(line.goodQuantity, "GOOD_OUTPUT_INVALID");
    nonNegative(line.rejectedQuantity, "REJECTED_OUTPUT_INVALID");
    if (line.goodQuantity + line.rejectedQuantity > line.plannedQuantity + 0.001) {
      throw new SectorValueProofError("OUTPUT_EXCEEDS_PLAN");
    }
    if (line.rejectedQuantity > 0) {
      requiredRef(line.rejectDispositionRef, "REJECT_DISPOSITION_REQUIRED");
      rejectedOutputLines += 1;
    }
    validateAuthoritativeQuantity(
      line.quantitySource,
      line.unit,
      line.goodQuantity,
      line.identityCode,
      line.scaleEvidence,
    );
    if (journey.inventoryApplied) {
      positive(line.inventoryQuantity, "FINISHED_INVENTORY_QUANTITY_INVALID");
      if (Math.abs(line.inventoryQuantity - line.goodQuantity) > 0.001) {
        throw new SectorValueProofError("FINISHED_INVENTORY_QUANTITY_MISMATCH");
      }
    }
    if (!journey.inventoryApplied && line.inventoryQuantity !== 0) {
      throw new SectorValueProofError("FINISHED_INVENTORY_NOT_APPLIED_MUST_BE_ZERO");
    }
  }
  if (journey.inventoryApplied && !journey.qualityApproved) {
    throw new SectorValueProofError("QUALITY_APPROVAL_REQUIRED_BEFORE_INVENTORY");
  }

  return {
    status: !journey.qualityApproved
      ? "PENDING_QUALITY"
      : journey.inventoryApplied
        ? "PROVED_SYNTHETIC"
        : "PENDING_INVENTORY",
    sector: "MANUFACTURING",
    stages: ["MATERIAL_ISSUE", "PRODUCTION_BATCH", "QUALITY_RELEASE", "FINISHED_INVENTORY"],
    authoritativeMaterialLines: journey.materials.length,
    authoritativeOutputLines: journey.outputs.length,
    rejectedOutputLines,
    visualEstimateAcceptedAsFinal: false,
    accountingPosted: false,
    externalPayment: false,
    customerDataWritten: false,
  };
}


