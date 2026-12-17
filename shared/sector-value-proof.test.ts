import { describe, expect, it } from "vitest";
import { proveSyntheticRetailJourney, type SyntheticRetailValueJourney } from "./sector-value-proof";

function fixture(): SyntheticRetailValueJourney {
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

describe("synthetic retail sector value proof", () => {
  it("proves order through inventory without payment or customer data", () => {
    expect(proveSyntheticRetailJourney("tenant-synthetic", fixture())).toMatchObject({
      status: "PROVED_SYNTHETIC", authoritativeQuantityLines: 1,
      cameraEvidenceLines: 1, codeIdentityLines: 1,
      visualEstimateAcceptedAsFinal: false, externalPayment: false, customerDataWritten: false,
    });
  });
  it("accepts a calibrated kg scale receipt", () => {
    const value = fixture(); value.lines = [{ sku: "SKU-KG", unit: "kg", orderedQuantity: 20,
      requestedQuantity: 20, receivedQuantity: 18.5, inventoryQuantity: 18.5,
      quantitySource: "CALIBRATED_SCALE", scaleEvidence: { deviceRef: "scale-1",
        calibrationReceiptRef: "calibration-1", measuredAt: "2026-10-17T14:00:00Z",
        grossKg: 19, tareKg: 0.5, netKg: 18.5 } }];
    expect(proveSyntheticRetailJourney("tenant-synthetic", value).status).toBe("PROVED_SYNTHETIC");
  });
  it("rejects type-erased, non-canonical and future scale timestamps", () => {
    const value = fixture();
    value.lines = [{ sku: "SKU-KG", unit: "kg", orderedQuantity: 20,
      requestedQuantity: 20, receivedQuantity: 18.5, inventoryQuantity: 18.5,
      quantitySource: "CALIBRATED_SCALE", scaleEvidence: { deviceRef: "scale-1",
        calibrationReceiptRef: "calibration-1", measuredAt: 123 as unknown as string,
        grossKg: 19, tareKg: 0.5, netKg: 18.5 } }];
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value))
      .toThrow("SCALE_TIMESTAMP_INVALID");

    value.lines[0].scaleEvidence!.measuredAt = "2026-02-31T00:00:00Z";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value))
      .toThrow("SCALE_TIMESTAMP_INVALID");

    value.lines[0].scaleEvidence!.measuredAt = "9999-01-01T00:00:00Z";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value))
      .toThrow("SCALE_TIMESTAMP_IN_FUTURE");
  });
  it("never accepts visual estimation as final inventory quantity", () => {
    const value = fixture(); value.lines[0].quantitySource = "VISUAL_ESTIMATE";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value)).toThrow("VISUAL_ESTIMATE_NOT_FINAL_QUANTITY");
  });
  it("camera evidence cannot replace a quantity source", () => {
    const value = fixture(); (value.lines[0] as any).quantitySource = "CAMERA";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value)).toThrow("QUANTITY_SOURCE_INVALID");
  });
  it("a code proves identity but barcode count must remain integral", () => {
    const value = fixture(); value.lines[0].receivedQuantity = 1.5; value.lines[0].inventoryQuantity = 1.5;
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value)).toThrow("BARCODE_COUNT_MUST_BE_INTEGER");
  });
  it("requires a receiver and server tenant match", () => {
    const value = fixture(); value.receiverRef = "";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value)).toThrow("RECEIVER_REF_REQUIRED");
    expect(() => proveSyntheticRetailJourney("tenant-other", fixture())).toThrow("TENANT_SCOPE_MISMATCH");
  });
  it("rejects over-receipt and inventory mismatch", () => {
    const over = fixture(); over.lines[0].receivedQuantity = 11;
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", over)).toThrow("RECEIPT_EXCEEDS_UPSTREAM_QUANTITY");
    const mismatch = fixture(); mismatch.lines[0].inventoryQuantity = 7;
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", mismatch)).toThrow("INVENTORY_QUANTITY_MISMATCH");
  });
  it("keeps an unapplied receipt pending with zero inventory", () => {
    const value = fixture(); value.inventoryApplied = false; value.lines[0].inventoryQuantity = 0;
    expect(proveSyntheticRetailJourney("tenant-synthetic", value).status).toBe("PENDING_INVENTORY");
  });
  it("rejects duplicate SKU linkage across stages", () => {
    const value = fixture(); value.lines.push({ ...value.lines[0] });
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", value)).toThrow("DUPLICATE_SKU");
  });
  it("rejects padded and control-character identifiers before reconciliation", () => {
    const padded = fixture(); padded.lines.push({ ...padded.lines[0], sku: " SKU-1 " });
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", padded)).toThrow("SKU_REQUIRED");
    const controlled = fixture(); controlled.lines[0].identityCode = "628000\n000001";
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", controlled)).toThrow("IDENTITY_CODE_INVALID");
  });
  it("rejects type-erased inventory gates and unsupported units", () => {
    const gate = fixture(); gate.inventoryApplied = "yes" as unknown as boolean;
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", gate)).toThrow("INVENTORY_APPLIED_INVALID");
    const unit = fixture(); unit.lines[0].unit = "crate" as never;
    expect(() => proveSyntheticRetailJourney("tenant-synthetic", unit)).toThrow("UNIT_INVALID");
  });
});

