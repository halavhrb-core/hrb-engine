import assert from "node:assert/strict";
import test from "node:test";
import {
  proveSyntheticManufacturingJourney,
  proveSyntheticRetailJourney,
} from "../shared/sector-value-proof.ts";

function retailFixture() {
  return {
    contractVersion: "hrb.sector-value-proof.v1", sector: "RETAIL", synthetic: true,
    tenantRef: "tenant-synthetic", orderRef: "order-synthetic", purchaseRequestRef: "purchase-synthetic",
    goodsReceiptRef: "receipt-synthetic", inventoryMovementRef: "movement-synthetic",
    receiverRef: "receiver-synthetic", supplierInvoiceRef: "invoice-synthetic",
    idempotencyKey: "idempotency-synthetic", inventoryApplied: true,
    lines: [{ sku: "SKU-1", unit: "piece", orderedQuantity: 10, requestedQuantity: 10,
      receivedQuantity: 8, inventoryQuantity: 8, quantitySource: "BARCODE_COUNT",
      identityCode: "628000000001", cameraEvidenceRef: "camera-evidence-1" }],
  };
}

function manufacturingFixture() {
  return {
    contractVersion: "hrb.sector-value-proof.v1", sector: "MANUFACTURING", synthetic: true,
    tenantRef: "tenant-synthetic", factoryRef: "factory-synthetic",
    productionOrderRef: "production-order-1", materialIssueRef: "material-issue-1",
    productionBatchRef: "production-batch-1", billOfMaterialsRef: "bom-1",
    issuedByRef: "operator-1", qualityReleaseRef: "quality-release-1",
    outputInventoryMovementRef: "finished-inventory-1", idempotencyKey: "manufacturing-proof-1",
    qualityApproved: true, inventoryApplied: true,
    materials: [{ sku: "RAW-1", lotRef: "raw-lot-1", unit: "piece",
      plannedQuantity: 100, issuedQuantity: 90, quantitySource: "BARCODE_COUNT",
      identityCode: "RAW-628000000001" }],
    outputs: [{ sku: "FINISHED-1", batchRef: "finished-batch-1", unit: "piece",
      plannedQuantity: 90, goodQuantity: 86, rejectedQuantity: 4,
      quantitySource: "COUNTED", inventoryQuantity: 86,
      rejectDispositionRef: "quality-hold-1" }],
  };
}

test("proves a bounded synthetic store journey", () => {
  assert.deepEqual(proveSyntheticRetailJourney("tenant-synthetic", retailFixture()), {
    status: "PROVED_SYNTHETIC", sector: "RETAIL",
    stages: ["ORDER", "PURCHASE", "RECEIPT", "INVENTORY"],
    authoritativeQuantityLines: 1, cameraEvidenceLines: 1, codeIdentityLines: 1,
    visualEstimateAcceptedAsFinal: false, externalPayment: false, customerDataWritten: false,
  });
});

test("accepts calibrated net weight and rejects visual final quantity", () => {
  const weight = retailFixture(); weight.lines = [{ sku: "SKU-KG", unit: "kg", orderedQuantity: 20,
    requestedQuantity: 20, receivedQuantity: 18.5, inventoryQuantity: 18.5,
    quantitySource: "CALIBRATED_SCALE", scaleEvidence: { deviceRef: "scale-1",
      calibrationReceiptRef: "calibration-1", measuredAt: "2026-10-17T14:00:00Z",
      grossKg: 19, tareKg: 0.5, netKg: 18.5 } }];
  assert.equal(proveSyntheticRetailJourney("tenant-synthetic", weight).status, "PROVED_SYNTHETIC");
  const visual = retailFixture(); visual.lines[0].quantitySource = "VISUAL_ESTIMATE";
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", visual), /VISUAL_ESTIMATE_NOT_FINAL_QUANTITY/);
});

test("fails closed on retail tenant, receiver, over-receipt and inventory mismatch", () => {
  assert.throws(() => proveSyntheticRetailJourney("tenant-other", retailFixture()), /TENANT_SCOPE_MISMATCH/);
  const receiver = retailFixture(); receiver.receiverRef = "";
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", receiver), /RECEIVER_REF_REQUIRED/);
  const over = retailFixture(); over.lines[0].receivedQuantity = 11;
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", over), /RECEIPT_EXCEEDS_UPSTREAM_QUANTITY/);
  const mismatch = retailFixture(); mismatch.lines[0].inventoryQuantity = 7;
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", mismatch), /INVENTORY_QUANTITY_MISMATCH/);
});

test("keeps non-authoritative visual retail evidence pending and out of the authoritative count", () => {
  const pending = retailFixture(); pending.inventoryApplied = false;
  pending.lines[0].quantitySource = "VISUAL_ESTIMATE";
  pending.lines[0].inventoryQuantity = 0;
  assert.deepEqual(proveSyntheticRetailJourney("tenant-synthetic", pending), {
    status: "PENDING_INVENTORY", sector: "RETAIL",
    stages: ["ORDER", "PURCHASE", "RECEIPT", "INVENTORY"],
    authoritativeQuantityLines: 0, cameraEvidenceLines: 1, codeIdentityLines: 1,
    visualEstimateAcceptedAsFinal: false, externalPayment: false, customerDataWritten: false,
  });
});

test("proves a material-to-finished-inventory manufacturing batch without side effects", () => {
  assert.deepEqual(proveSyntheticManufacturingJourney("tenant-synthetic", manufacturingFixture()), {
    status: "PROVED_SYNTHETIC", sector: "MANUFACTURING",
    stages: ["MATERIAL_ISSUE", "PRODUCTION_BATCH", "QUALITY_RELEASE", "FINISHED_INVENTORY"],
    authoritativeMaterialLines: 1, authoritativeOutputLines: 1, rejectedOutputLines: 1,
    visualEstimateAcceptedAsFinal: false, accountingPosted: false,
    externalPayment: false, customerDataWritten: false,
  });
});

test("rejects over-issued materials and visual estimates in manufacturing", () => {
  const over = manufacturingFixture(); over.materials[0].issuedQuantity = 101;
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", over), /MATERIAL_ISSUE_EXCEEDS_PLAN/);
  const visual = manufacturingFixture(); visual.outputs[0].quantitySource = "VISUAL_ESTIMATE";
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", visual), /VISUAL_ESTIMATE_NOT_FINAL_QUANTITY/);
});

test("blocks finished inventory until quality approval and exact quantity reconciliation", () => {
  const quality = manufacturingFixture(); quality.qualityApproved = false;
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", quality), /QUALITY_APPROVAL_REQUIRED_BEFORE_INVENTORY/);
  const mismatch = manufacturingFixture(); mismatch.outputs[0].inventoryQuantity = 85;
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", mismatch), /FINISHED_INVENTORY_QUANTITY_MISMATCH/);
  const pending = manufacturingFixture(); pending.qualityApproved = false; pending.inventoryApplied = false;
  pending.outputs[0].inventoryQuantity = 0;
  assert.equal(proveSyntheticManufacturingJourney("tenant-synthetic", pending).status, "PENDING_QUALITY");
});

test("accepts calibrated kg output and rejects duplicate material lots", () => {
  const weight = manufacturingFixture(); weight.outputs = [{ sku: "FINISHED-KG", batchRef: "finished-batch-kg",
    unit: "kg", plannedQuantity: 20, goodQuantity: 18.5, rejectedQuantity: 1.5,
    quantitySource: "CALIBRATED_SCALE", inventoryQuantity: 18.5,
    rejectDispositionRef: "quality-hold-kg", scaleEvidence: { deviceRef: "scale-1",
      calibrationReceiptRef: "calibration-1", measuredAt: "2026-10-20T12:00:00Z",
      grossKg: 19, tareKg: 0.5, netKg: 18.5 } }];
  assert.equal(proveSyntheticManufacturingJourney("tenant-synthetic", weight).status, "PROVED_SYNTHETIC");
  const duplicate = manufacturingFixture(); duplicate.materials.push({ ...duplicate.materials[0] });
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", duplicate), /DUPLICATE_MATERIAL_LOT/);
});

test("fails closed on manufacturing tenant and rejected output without disposition", () => {
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-other", manufacturingFixture()), /TENANT_SCOPE_MISMATCH/);
  const noDisposition = manufacturingFixture(); delete noDisposition.outputs[0].rejectDispositionRef;
  assert.throws(() => proveSyntheticManufacturingJourney("tenant-synthetic", noDisposition), /REJECT_DISPOSITION_REQUIRED/);
});

test("rejects non-finite finished inventory and calibrated net quantities", () => {
  const inventory = manufacturingFixture();
  inventory.outputs[0].inventoryQuantity = Number.NaN;
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", inventory),
    /FINISHED_INVENTORY_QUANTITY_INVALID/,
  );

  const weight = manufacturingFixture();
  weight.outputs = [{ sku: "FINISHED-KG", batchRef: "finished-batch-kg",
    unit: "kg", plannedQuantity: 20, goodQuantity: 18.5, rejectedQuantity: 1.5,
    quantitySource: "CALIBRATED_SCALE", inventoryQuantity: 18.5,
    rejectDispositionRef: "quality-hold-kg", scaleEvidence: { deviceRef: "scale-1",
      calibrationReceiptRef: "calibration-1", measuredAt: "2026-10-23T06:00:00Z",
      grossKg: 19, tareKg: 0.5, netKg: Number.NaN } }];
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", weight),
    /SCALE_NET_INVALID/,
  );
});

test("rejects padded and control-character identifiers before sector reconciliation", () => {
  const padded = retailFixture();
  padded.lines.push({ ...padded.lines[0], sku: " SKU-1 " });
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", padded),
    /SKU_REQUIRED/,
  );

  const controlled = manufacturingFixture();
  controlled.outputs[0].batchRef = "batch\nforged";
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", controlled),
    /OUTPUT_BATCH_REQUIRED/,
  );
});

test("rejects type-erased, non-canonical and future scale timestamps", () => {
  const scaleLine = measuredAt => ({
    sku: "SKU-KG", unit: "kg", orderedQuantity: 20, requestedQuantity: 20,
    receivedQuantity: 18.5, inventoryQuantity: 18.5,
    quantitySource: "CALIBRATED_SCALE", scaleEvidence: {
      deviceRef: "scale-1", calibrationReceiptRef: "calibration-1", measuredAt,
      grossKg: 19, tareKg: 0.5, netKg: 18.5,
    },
  });
  const numeric = retailFixture(); numeric.lines = [scaleLine(123)];
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", numeric),
    /SCALE_TIMESTAMP_INVALID/,
  );
  const rollover = retailFixture();
  rollover.lines = [scaleLine("2026-02-31T00:00:00Z")];
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", rollover),
    /SCALE_TIMESTAMP_INVALID/,
  );
  const future = retailFixture();
  future.lines = [scaleLine("9999-01-01T00:00:00Z")];
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", future),
    /SCALE_TIMESTAMP_IN_FUTURE/,
  );
  const manufacturingFuture = manufacturingFixture();
  manufacturingFuture.outputs[0].unit = "kg";
  manufacturingFuture.outputs[0].goodQuantity = 18.5;
  manufacturingFuture.outputs[0].rejectedQuantity = 1.5;
  manufacturingFuture.outputs[0].plannedQuantity = 20;
  manufacturingFuture.outputs[0].inventoryQuantity = 18.5;
  manufacturingFuture.outputs[0].quantitySource = "CALIBRATED_SCALE";
  manufacturingFuture.outputs[0].scaleEvidence = {
    deviceRef: "scale-1", calibrationReceiptRef: "calibration-1",
    measuredAt: "9999-01-01T00:00:00Z",
    grossKg: 19, tareKg: 0.5, netKg: 18.5,
  };
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", manufacturingFuture),
    /SCALE_TIMESTAMP_IN_FUTURE/,
  );
});

test("rejects type-erased proof gates and unsupported units at runtime", () => {
  const retailGate = retailFixture();
  retailGate.inventoryApplied = "yes";
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", retailGate),
    /INVENTORY_APPLIED_INVALID/,
  );

  const retailUnit = retailFixture();
  retailUnit.lines[0].unit = "crate";
  assert.throws(
    () => proveSyntheticRetailJourney("tenant-synthetic", retailUnit),
    /UNIT_INVALID/,
  );

  const qualityGate = manufacturingFixture();
  qualityGate.qualityApproved = 1;
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", qualityGate),
    /QUALITY_APPROVED_INVALID/,
  );

  const inventoryGate = manufacturingFixture();
  inventoryGate.inventoryApplied = "yes";
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", inventoryGate),
    /INVENTORY_APPLIED_INVALID/,
  );

  const materialUnit = manufacturingFixture();
  materialUnit.materials[0].unit = "crate";
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", materialUnit),
    /MATERIAL_UNIT_INVALID/,
  );

  const outputUnit = manufacturingFixture();
  outputUnit.outputs[0].unit = "liter";
  assert.throws(
    () => proveSyntheticManufacturingJourney("tenant-synthetic", outputUnit),
    /OUTPUT_UNIT_INVALID/,
  );
});

