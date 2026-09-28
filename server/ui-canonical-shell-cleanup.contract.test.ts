import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const layout = readFileSync(
  new URL("../client/src/components/Layout.tsx", import.meta.url),
  "utf8",
);

describe("canonical HRB shell cleanup", () => {
  it("keeps the old templates URL as a compatibility redirect only", () => {
    expect(app).not.toContain("./pages/IndustryTemplates");
    expect(app).toContain(
      'path="templates" element={<Navigate to="/setup/template" replace />}',
    );
  });

  it("provides obvious home and logout actions in the canonical shell", () => {
    expect(layout).toContain('aria-label="الرئيسية"');
    expect(layout).toContain('aria-label="تسجيل الخروج"');
    expect(layout).toContain("await logout()");
    expect(layout).toContain('window.location.assign("/login")');
  });

  it("does not ship the orphan legacy shell and root pages", () => {
    const removed = [
      "../client/src/components/HRBLayout.tsx",
      "../client/src/components/DashboardLayout.tsx",
      "../client/src/components/DashboardLayoutSkeleton.tsx",
      "../client/src/pages/IndustryTemplates.tsx",
      "../client/src/pages/TripsPage.tsx",
      "../client/src/pages/VehiclesPage.tsx",
      "../client/src/pages/InvoicesPage.tsx",
      "../client/src/pages/EmployeesPage.tsx",
      "../client/src/pages/ShipmentsPage.tsx",
      "../client/src/pages/CustomersPage.tsx",
      "../client/src/pages/SparePartsPage.tsx",
    ];
    for (const relativePath of removed) {
      expect(existsSync(new URL(relativePath, import.meta.url))).toBe(false);
    }
  });
});
