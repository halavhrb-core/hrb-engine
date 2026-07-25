import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(relativePath: string) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("enterprise UI production guards", () => {
  it("does not reintroduce a fixed million-riyal insurance claim", () => {
    const layout = source("client/src/components/Layout.tsx");
    const dashboard = source("client/src/pages/Dashboard.tsx");
    const shipments = source("client/src/pages/logistics/Shipments.tsx");

    expect(layout).not.toContain("1,000,000");
    expect(dashboard).not.toContain("1,000,000");
    expect(shipments).not.toContain("1,000,000");
  });

  it("uses the central navigation registry rather than a local static sidebar", () => {
    const layout = source("client/src/components/Layout.tsx");
    expect(layout).toContain("buildEnterpriseNavigation");
    expect(layout).not.toContain("const navGroups:");
  });

  it("keeps sector routes independent with legacy redirects", () => {
    const app = source("client/src/App.tsx");
    expect(app).toContain('path="sectors/manufacturing"');
    expect(app).toContain('path="sectors/agriculture"');
    expect(app).toContain('path="locations/factories" element={<Navigate to="/sectors/manufacturing"');
    expect(app).toContain('path="locations/farms" element={<Navigate to="/sectors/agriculture"');
  });

  it("does not silently assign customer 1 when creating a shipment", () => {
    const shipments = source("client/src/pages/logistics/Shipments.tsx");
    expect(shipments).not.toMatch(/customerId[^\n]+\|\|\s*1/);
    expect(shipments).toContain("اختر عميلاً مسجلاً");
  });
});
