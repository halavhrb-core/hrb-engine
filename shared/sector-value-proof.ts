export type QuantitySource =
  | "COUNTED"
  | "BARCODE_COUNT"
  | "CALIBRATED_SCALE"
  | "VISUAL_ESTIMATE";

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
  scaleEvidence?: {
    deviceRef: string;
    calibrationReceiptRef: string;
    measuredAt: string;
    grossKg: number;
    tareKg: number;
    netKg: number;
  };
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

export class SectorValueProofError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function requiredRef(value: unknown, code: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length < 3 || value.length > 190) {
    throw new SectorValueProofError(code);
  }
}

function positive(value: number, code: string) {
  if (!Number.isFinite(value) || value <= 0) throw new SectorValueProofError(code);
}

function validateScale(line: RetailJourneyLine) {
  const evidence = line.scaleEvidence;
  if (!evidence || line.unit !== "kg") {
    throw new SectorValueProofError("CALIBRATED_SCALE_EVIDENCE_REQUIRED");
  }
  requiredRef(evidence.deviceRef, "SCALE_DEVICE_REQUIRED");
  requiredRef(evidence.calibrationReceiptRef, "SCALE_CALIBRATION_RECEIPT_REQUIRED");
  if (!Number.isFinite(Date.parse(evidence.measuredAt))) {
    throw new SectorValueProofError("SCALE_TIMESTAMP_INVALID");
  }
  positive(evidence.grossKg, "SCALE_GROSS_INVALID");
  if (!Number.isFinite(evidence.tareKg) || evidence.tareKg < 0 || evidence.tareKg >= evidence.grossKg) {
    throw new SectorValueProofError("SCALE_TARE_INVALID");
  }
  const calculatedNet = evidence.grossKg - evidence.tareKg;
  if (Math.abs(calculatedNet - evidence.netKg) > 0.001 || Math.abs(evidence.netKg - line.receivedQuantity) > 0.001) {
    throw new SectorValueProofError("SCALE_NET_QUANTITY_MISMATCH");
  }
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
  if (!Array.isArray(journey.lines) || journey.lines.length < 1 || journey.lines.length > 200) {
    throw new SectorValueProofError("LINES_REQUIRED");
  }
  const skus = new Set<string>();
  let cameraEvidenceLines = 0;
  let codeIdentityLines = 0;
  for (const line of journey.lines) {
    requiredRef(line.sku, "SKU_REQUIRED");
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
      validateScale(line);
    } else if (line.quantitySource === "BARCODE_COUNT") {
      requiredRef(line.identityCode, "BARCODE_IDENTITY_REQUIRED");
      if (!Number.isInteger(line.receivedQuantity)) throw new SectorValueProofError("BARCODE_COUNT_MUST_BE_INTEGER");
    } else if (line.quantitySource === "COUNTED") {
      if (!Number.isInteger(line.receivedQuantity)) throw new SectorValueProofError("COUNTED_QUANTITY_MUST_BE_INTEGER");
    } else {
      throw new SectorValueProofError("QUANTITY_SOURCE_INVALID");
    }
    if (journey.inventoryApplied && Math.abs(line.inventoryQuantity - line.receivedQuantity) > 0.001) {
      throw new SectorValueProofError("INVENTORY_QUANTITY_MISMATCH");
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
