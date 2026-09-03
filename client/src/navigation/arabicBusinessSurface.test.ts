import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const root = process.cwd();
const connectorSource = readFileSync(resolve(root, "client/src/pages/OwnerConnectorCatalogPage.tsx"), "utf8");
const posSource = readFileSync(resolve(root, "client/src/pages/retail/POSCashier.tsx"), "utf8");

describe("Arabic business surfaces", () => {
  it("keeps tenant-owner connector guidance distinct from platform ownership", () => {
    expect(connectorSource).toContain("هذه مساحة مالك المؤسسة وليست إدارة المنصة");
    expect(connectorSource).toContain("هذه صفحة مالك المؤسسة وليست صفحة مالك المنصة");
    expect(connectorSource).toContain("موصلات المؤسسة");
  });

  it("does not expose raw technical connector codes in visible labels", () => {
    for (const visibleLiteral of [
      "محاسبة / ERP آخر",
      "كاميرات أو NVR عبر ONVIF",
      "ملف موقّع CSV / Excel",
      "قارئ USB",
      "Bluetooth/HID",
      "USB أو Ethernet",
    ]) {
      expect(connectorSource).not.toContain(visibleLiteral);
    }
    expect(connectorSource).not.toContain("{profile.display_name} · {profile.source_kind}");
    expect(connectorSource).not.toContain("{contract.source_kind} · {contract.adapter_mode} · {contract.state}");
    expect(connectorSource).toContain("sourceKindLabel(String(profile.source_kind))");
    expect(connectorSource).toContain("adapterModeLabel(String(contract.adapter_mode))");
    expect(connectorSource).toContain("contractStateLabel(String(contract.state))");
  });

  it("keeps the supermarket cashier and customer surfaces Arabic-first", () => {
    for (const visibleLiteral of [
      "HRB Customer Display",
      "HRB Pocket POS",
      "باركود / SKU / قارئ USB أو Bluetooth",
      "قارئ USB السلكي",
    ]) {
      expect(posSource).not.toContain(visibleLiteral);
    }
    expect(posSource).toContain("شاشة عميل HRB");
    expect(posSource).toContain("نقطة بيع HRB بالجوال");
    expect(posSource).toContain("باركود أو رمز الصنف أو قارئ سلكي أو لاسلكي");
  });

  it("translates dynamic operational codes before rendering them", () => {
    expect(posSource).not.toContain("{match.sector} · {match.sku_ref}");
    expect(posSource).not.toContain(">{sale.payment_method}<");
    expect(posSource).toContain("sectorLabel(String(match.sector))");
    expect(posSource).toContain("paymentMethodLabel(String(sale.payment_method))");
    expect(posSource).toContain("رمز الصنف: {line.sku_ref}");
  });
});
