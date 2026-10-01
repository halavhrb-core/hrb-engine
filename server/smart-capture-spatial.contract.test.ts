import fs from "node:fs";
import { describe, expect, it } from "vitest";

const router = fs.readFileSync("server/routers/smartCaptureSpatial.ts", "utf8");
const migration = fs.readFileSync(
  "drizzle/0063_smart_capture_spatial_engine.sql",
  "utf8",
);
const appRouter = fs.readFileSync("server/routers.ts", "utf8");
const rbac = fs.readFileSync("server/auth/rbac.ts", "utf8");
const page = fs.readFileSync("client/src/pages/SmartCapturePage.tsx", "utf8");

describe("HRB Smart Spatial Capture contract", () => {
  it("mounts the tenant-admitted spatial router", () => {
    expect(appRouter).toContain("smartCaptureSpatial: smartCaptureSpatialRouter");
    expect(router).toContain("admittedTenantProcedure");
  });

  it("requires structure, coverage and measurements before 100%", () => {
    expect(router).toContain("structurePercent * 0.15");
    expect(router).toContain("coveragePercent * 0.55");
    expect(router).toContain("measurementPercent * 0.30");
    expect(router).toContain("SMART_CAPTURE_SPATIAL_NOT_100_PERCENT");
  });

  it("persists zones, dynamic tasks and camera findings", () => {
    expect(migration).toContain("smart_capture_zones");
    expect(migration).toContain("smart_capture_spatial_tasks");
    expect(migration).toContain("smart_capture_camera_findings");
  });

  it("never treats visual dimensions as authoritative", () => {
    expect(page).toContain("HRB لا يخمّن الأبعاد بالمتر من صورة عادية");
    expect(router).toContain("measurement_confirmed");
  });

  it("keeps theft/person inference constrained to operational risk", () => {
    expect(router).toContain("لا تتهم أي شخص بالسرقة");
    expect(router).toContain("ليست استنتاجاً بوقوع سرقة");
    expect(router).toContain("ليست تعرّفاً على الهوية");
  });

  it("maps the route to the dashboard permission boundary", () => {
    expect(rbac).toContain('"/smart-capture": "dashboard"');
  });
});
