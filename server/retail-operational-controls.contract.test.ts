import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("retail operational controls contract", () => {
  const controls = read("server/routers/retailOperationalControls.ts");
  const purchases = read("server/routers/retailPurchaseWorkflow.ts");
  const connectors = read("server/routers/retailConnectorContracts.ts");
  const migration45 = read("drizzle/0045_retail_operational_controls.sql");
  const migration46 = read("drizzle/0046_retail_purchase_workflow.sql");
  const migration47 = read("drizzle/0047_retail_connector_contracts.sql");
  const app = read("server/routers.ts");
  const ui = read("client/src/pages/retail/RetailOperationsPage.tsx");

  it("keeps user permissions tenant-bound, timed and revocable", () => {
    for (const term of ["tenant_id", "user_open_id", "branch_id", "warehouse_id", "cash_drawer_ref", "expires_at"]) {
      expect(migration45).toContain(term);
    }
    expect(controls).toContain("RETAIL_OPERATION_SCOPE_FORBIDDEN");
    expect(controls).toContain("status='REVOKED'");
    expect(controls).toContain("OWNER_OPERATION_REQUIRED");
    expect(controls).toContain("ACTIVE_TENANT_MEMBER_NOT_FOUND");
    expect(controls).toContain("approverIdentityExposed: false as const");
  });

  it("enforces a purchase-to-receipt-to-match-to-payment-request separation", () => {
    for (const term of ["retail_purchase_requests", "retail_goods_receipts", "retail_payment_requests", "retail_shift_closures", "retail_goods_receipt_line_once_uq"]) {
      expect(migration46).toContain(term);
    }
    expect(purchases).toContain("PURCHASE_REQUEST_NOT_APPROVED");
    expect(purchases).toContain("RECEIVER_CANNOT_MATCH_OWN_RECEIPT");
    expect(purchases).toContain("ONLY_MATCHING_ACCOUNTANT_CAN_REQUEST_PAYMENT");
    expect(purchases).toContain("CASHIER_CANNOT_REVIEW_OWN_SHIFT");
    expect(purchases).toContain("externalPayment: false as const");
    expect(purchases).not.toContain("fetch(");
    expect(purchases).not.toContain("axios");
  });

  it("requires evidence before any connector profile is marked active", () => {
    expect(migration47).toContain("retail_connector_contract_evidence_for_approval_ck");
    expect(connectors).toContain("PENDING_VENDOR_EVIDENCE");
    expect(connectors).toContain("SYNTHETIC_TEST_READY");
    expect(connectors).toContain("APPROVED_READ_ONLY");
    expect(connectors).toContain("providerConnected: false as const");
    expect(connectors).toContain("writeBackEnabled: false as const");
    expect(connectors).not.toContain("fetch(");
    expect(connectors).not.toContain("axios");
  });

  it("mounts the server routes and gives each worker a limited UI surface", () => {
    expect(app).toContain("retailOperationalControls: retailOperationalControlsRouter");
    expect(app).toContain("retailPurchaseWorkflow: retailPurchaseWorkflowRouter");
    expect(app).toContain("retailConnectorContracts: retailConnectorContractsRouter");
    expect(ui).toContain("شاشة اختصاصك فقط");
    expect(ui).toContain("لن ترى هوية من اعتمد أو رفض");
    expect(ui).toContain("لا يملك تنفيذ التحويل البنكي");
  });
});
