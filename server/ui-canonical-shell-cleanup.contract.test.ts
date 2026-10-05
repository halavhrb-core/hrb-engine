import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const layout = readFileSync(
  new URL("../client/src/components/Layout.tsx", import.meta.url),
  "utf8",
);

describe("canonical HRB shell cleanup", () => {
  it("keeps the legacy IndustryTemplates page removed while /templates is a real canonical builder", () => {
    expect(app).not.toContain("./pages/IndustryTemplates");
    expect(app).toContain('const TemplatesPage = lazy(() => import("./pages/TemplatesPage"));');
    expect(app).toContain('path="templates" element={<TemplatesPage />}');
    expect(app).not.toContain('path="templates" element={<Navigate to="/setup/template" replace />}');
  });

  it("provides obvious home and logout actions in the canonical shell", () => {
    expect(layout).toContain('aria-label="الرئيسية"');
    expect(layout).toContain('aria-label="تسجيل الخروج"');
    expect(layout).toContain("await logout()");
    expect(layout).toContain('window.location.assign("/login")');
  });

  it("redirects legacy logistics list URLs to canonical operational screens", () => {
    expect(app).toContain('path="logistics/shipments-list" element={<Navigate to="/logistics/shipments" replace />}');
    expect(app).toContain('path="logistics/trips-list" element={<Navigate to="/logistics/trips" replace />}');
    expect(app).toContain('path="logistics/fleet-list" element={<Navigate to="/logistics/fleet" replace />}');
    expect(app).toContain('path="logistics/customers-list" element={<Navigate to="/logistics/customers" replace />}');
    expect(app).not.toContain("./pages/ShipmentsPage");
    expect(app).not.toContain("./pages/TripsPage");
    expect(app).not.toContain("./pages/VehiclesPage");
    expect(app).not.toContain("./pages/CustomersPage");
  });

  it("keeps readiness and invoices inside the canonical shell only", () => {
    const readiness = readFileSync(
      new URL("../client/src/pages/ReadinessPage.tsx", import.meta.url),
      "utf8",
    );
    const invoices = readFileSync(
      new URL("../client/src/pages/accounting/Invoices.tsx", import.meta.url),
      "utf8",
    );
    expect(readiness).not.toContain("HRBLayout");
    expect(invoices).not.toContain("HRBLayout");
    expect(invoices).not.toContain("../InvoicesPage");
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
