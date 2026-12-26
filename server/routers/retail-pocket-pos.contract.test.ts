import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pos = readFileSync(
  resolve(__dirname, "../../client/src/pages/retail/POSCashier.tsx"),
  "utf8",
);
const scanner = readFileSync(
  resolve(__dirname, "../../client/src/components/BarcodeScanner.tsx"),
  "utf8",
);
const retailDashboard = readFileSync(
  resolve(__dirname, "../../client/src/pages/retail/RetailDashboard.tsx"),
  "utf8",
);
const visualControl = readFileSync(
  resolve(__dirname, "./retailVisualControl.ts"),
  "utf8",
);
const emergencyMigration = readFileSync(
  resolve(__dirname, "../../drizzle/0059_retail_emergency_keyboard_wedge.sql"),
  "utf8",
);

describe("HRB Pocket POS continuity contract", () => {
  it("keeps the mobile fallback discoverable from the retail workspace", () => {
    expect(retailDashboard).toContain('to="/retail/pos"');
    expect(retailDashboard).toContain("Pocket POS");
    expect(retailDashboard).not.toMatch(/الجوري|0557598446|واتساب/i);
  });

  it("persists an unfinished cart and exposes a separate narrow customer display", () => {
    expect(pos).toContain("hrb:pocket-pos:active");
    expect(pos).toContain("hrb:pocket-pos:private");
    expect(pos).toContain("hrb:pocket-pos:customer");
    expect(pos).toContain("customerDisplay");
    expect(pos).toContain("CustomerCartSnapshot");
    expect(pos).toContain('name: line.name');
    expect(pos).toContain('quantity: line.quantity');
    expect(pos).toContain('sellPrice: line.sellPrice');
    expect(pos).not.toMatch(/الجوري|0557598446|واتساب/i);
  });

  it("records how the barcode was acquired instead of labelling every scan as camera", () => {
    expect(scanner).toContain('"MOBILE_CAMERA" | "KEYBOARD_WEDGE_SCANNER" | "MANUAL"');
    expect(scanner).toContain('looksLikeKeyboardWedge');
    expect(scanner).toContain('"KEYBOARD_WEDGE_SCANNER"');
    expect(scanner).toContain('emit(manualCode, "MANUAL")');
    expect(scanner).toContain('emit(code, "MOBILE_CAMERA")');
    expect(pos).toContain("القارئ السلكي يحتاج كمبيوترًا بديلاً أو اتصالاً تم اختباره");
    expect(pos).toContain("sourceKind,");
    expect(visualControl).toContain('z.enum(["MOBILE_CAMERA","KEYBOARD_WEDGE_SCANNER","MANUAL"])');
  });

  it("keeps rapid repeat barcode scans distinct and camera view stable", () => {
    expect(pos).toContain("const activeScan = scanQueue[0]");
    expect(pos).toContain("id: ++nextScanId.current");
    expect(pos).toContain("enqueuePOSScan(current, attempt)");
    expect(pos).toContain("completePOSScan(current, activeScan.id)");
    expect(pos).toContain("scanQueue.length > 0");
    expect(pos).toContain("تجاوز هذا الرمز");
    expect(scanner).toContain('if (source === "MOBILE_CAMERA")');
    expect(scanner).toContain('code !== visibleCode');
    expect(scanner).toContain("suppressRepeatedCameraFrame");
  });

  it("locks checkout and scanner input until posting or queue synchronization settles", () => {
    expect(pos).toContain("if (posting.current || scanQueue.length > 0) return");
    expect(pos).toContain("if (posting.current) return");
    expect(pos).toContain("<fieldset disabled={isPosting}");
    expect(pos).toContain("const completeSale = () => withPostingLock(");
    expect(pos).toContain("const syncPendingSales = () => withPostingLock(");
    expect(pos).toMatch(/finally\s*\{\s*posting.current = false;\s*setIsPosting\(false\)/);
  });

  it("keeps rejected sales in the cart and replays unconfirmed sales with the original reference", () => {
    expect(pos).toContain("emergencySaleQueueKey");
    expect(pos).toContain("enqueueEmergencySale");
    expect(pos).toContain("syncPendingSales");
    expect(pos).toContain("مزامنة العمليات المؤقتة");
    expect(pos).toContain("لم يصل تأكيد البيع");
    expect(pos).not.toContain("لم يخصم HRB المخزون بعد");
    expect(pos).toMatch(/code === "CONFLICT"[\s\S]*?return;[\s\S]*?if \(error\?\.data\?\.code\)[\s\S]*?return;[\s\S]*?queueCurrentSale\(completedSaleRef, occurredAt\)/);
    expect(pos).toContain("occurredAt: queued.occurredAt");
    expect(pos).toContain("saleRef: queued.saleRef");
    expect(pos).toContain("tenantId && userId > 0 && branchId && cashDrawerRef");
  });

  it("prints only an already confirmed operational receipt through the browser print dialog", () => {
    expect(pos).toContain("const printLastReceipt");
    expect(pos).toContain("if (!lastReceipt) return");
    expect(pos).toContain("receiptWindow.print()");
    expect(pos).toContain("طباعة الإيصال التشغيلي");
    expect(pos).toContain("الفاتورة الضريبية تصدر من المسار المعتمد فقط");
  });

  it("keeps checkout server-authoritative and idempotent", () => {
    expect(visualControl).toContain("FOR UPDATE");
    expect(visualControl).toContain("ON CONFLICT (tenant_id,sale_ref) DO NOTHING");
    expect(visualControl).toContain("INSUFFICIENT_STOCK");
    expect(visualControl).toContain("OPERATIONAL_RECEIPT_ONLY");
    expect(visualControl).toContain("retail_emergency_sale_lines");
    expect(emergencyMigration).toContain("KEYBOARD_WEDGE_SCANNER");
    expect(emergencyMigration).toContain("BLUETOOTH_SCANNER");
  });
});
