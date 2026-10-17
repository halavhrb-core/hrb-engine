import assert from "node:assert/strict";
import test from "node:test";
import { proveSyntheticRetailJourney } from "../shared/sector-value-proof.ts";

function fixture() {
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

test("proves a bounded synthetic store journey", () => {
  assert.deepEqual(proveSyntheticRetailJourney("tenant-synthetic", fixture()), {
    status: "PROVED_SYNTHETIC", sector: "RETAIL",
    stages: ["ORDER", "PURCHASE", "RECEIPT", "INVENTORY"],
    authoritativeQuantityLines: 1, cameraEvidenceLines: 1, codeIdentityLines: 1,
    visualEstimateAcceptedAsFinal: false, externalPayment: false, customerDataWritten: false,
  });
});

test("accepts calibrated net weight and rejects visual final quantity", () => {
  const weight = fixture(); weight.lines = [{ sku: "SKU-KG", unit: "kg", orderedQuantity: 20,
    requestedQuantity: 20, receivedQuantity: 18.5, inventoryQuantity: 18.5,
    quantitySource: "CALIBRATED_SCALE", scaleEvidence: { deviceRef: "scale-1",
      calibrationReceiptRef: "calibration-1", measuredAt: "2026-10-17T14:00:00Z",
      grossKg: 19, tareKg: 0.5, netKg: 18.5 } }];
  assert.equal(proveSyntheticRetailJourney("tenant-synthetic", weight).status, "PROVED_SYNTHETIC");
  const visual = fixture(); visual.lines[0].quantitySource = "VISUAL_ESTIMATE";
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", visual), /VISUAL_ESTIMATE_NOT_FINAL_QUANTITY/);
});

test("fails closed on tenant, receiver, over-receipt and inventory mismatch", () => {
  assert.throws(() => proveSyntheticRetailJourney("tenant-other", fixture()), /TENANT_SCOPE_MISMATCH/);
  const receiver = fixture(); receiver.receiverRef = "";
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", receiver), /RECEIVER_REF_REQUIRED/);
  const over = fixture(); over.lines[0].receivedQuantity = 11;
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", over), /RECEIPT_EXCEEDS_UPSTREAM_QUANTITY/);
  const mismatch = fixture(); mismatch.lines[0].inventoryQuantity = 7;
  assert.throws(() => proveSyntheticRetailJourney("tenant-synthetic", mismatch), /INVENTORY_QUANTITY_MISMATCH/);
});
