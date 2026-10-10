import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../client/src/pages/locations/Factories.tsx", import.meta.url), "utf8");
const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
const backend = readFileSync(new URL("./routers/manufacturing.ts", import.meta.url), "utf8");

describe("manufacturing UI consolidation", () => {
  it("keeps one canonical manufacturing route and a legacy redirect", () => {
    expect(app).toContain('path="sectors/manufacturing"');
    expect(app).toContain('path="locations/factories" element={<Navigate to="/sectors/manufacturing" replace />}');
  });

  it("replaces the old EmptyState-only page with live manufacturing tRPC calls", () => {
    expect(page).not.toContain("EmptyState");
    expect(page).toContain("trpc.manufacturing.summary");
    expect(page).toContain("trpc.manufacturing.listProducts");
    expect(page).toContain("trpc.manufacturing.listBatches");
    expect(page).toContain("trpc.manufacturing.createProduct");
    expect(page).toContain("trpc.manufacturing.createBatch");
    expect(page).toContain("trpc.manufacturing.updateBatch");
  });

  it("registers one manufacturing namespace over tenant-scoped PostgreSQL tables", () => {
    expect(routers).toContain('import { manufacturingRouter } from "./routers/manufacturing";');
    expect(routers).toContain("manufacturing: manufacturingRouter");
    expect(backend).toContain('admittedEnterpriseProcedure(\n  "manufacturing"');
    expect(backend).toContain("manufacturing_products");
    expect(backend).toContain("production_batches");
    expect(backend).toContain("tenant_id=${ctx.tenantId}");
  });
});
