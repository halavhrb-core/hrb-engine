import { describe, expect, it } from "vitest";
import { getZatcaReadiness, submitInvoice, validateInvoice } from "./zatca";

const invoice = {
  invoiceNumber: "INV-TEST-001",
  issueDate: "2026-08-16",
  totalAmount: 115,
  vatAmount: 15,
  buyerName: "Test Buyer",
  buyerVatNumber: "300000000000003",
  items: [{ description: "Service", quantity: 1, unitPrice: 100, vatRate: 15 }],
};

describe("ZATCA activation boundary", () => {
  it("reports the exact missing activation prerequisites without exposing values", () => {
    expect(getZatcaReadiness({})).toEqual({
      ready: false,
      code: "ZATCA_NOT_CONFIGURED",
      missing: ["ZATCA_API_URL", "ZATCA_API_KEY", "ZATCA_CERT_PATH"],
    });
  });

  it("does not claim submission or validation before a real signed adapter exists", async () => {
    await expect(submitInvoice(invoice)).resolves.toMatchObject({ success: false });
    await expect(validateInvoice("uuid-test")).resolves.toMatchObject({ valid: false });
  });
});
