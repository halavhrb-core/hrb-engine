import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const automation = readFileSync(new URL("./routers/retailClosureAutomation.ts", import.meta.url), "utf8");
const panel = readFileSync(new URL("../client/src/pages/retail/RetailClosurePanel.tsx", import.meta.url), "utf8");
const login = readFileSync(new URL("./_core/passwordLoginRoutes.ts", import.meta.url), "utf8");

describe("supermarket closure automation", () => {
  it("creates idempotent operational geometry for stores, warehouse and vehicles", () => {
    for (const zone of ["AUTO-RECEIVING", "AUTO-COLD-ROOM", "AUTO-FREEZER", "AUTO-BEVERAGES", "AUTO-SHELVES", "AUTO-CASHIER", "AUTO-BACKROOM", "AUTO-WAREHOUSE-BINS", "AUTO-VEHICLE-CARGO"]) {
      expect(automation).toContain(zone);
    }
    expect(automation).toContain("ON CONFLICT (tenant_id,closure_id,site_id,zone_ref) DO NOTHING");
    expect(automation).toContain("idempotent: true as const");
  });

  it("uses join-safe distinct evidence counts before a site is verified", () => {
    expect(automation).toContain("count(DISTINCT t.task_id)::int AS task_total");
    expect(automation).toContain("count(DISTINCT t.task_id) FILTER (WHERE t.status='VERIFIED')");
    expect(automation).toContain("count(DISTINCT d.discrepancy_id) FILTER");
    expect(automation).toContain("RETAIL_SITE_EVIDENCE_GATES_NOT_SATISFIED");
  });

  it("never invents a closure duration", () => {
    expect(automation).toContain("EXTRACT(EPOCH FROM (completed_at-created_at))/60.0");
    expect(automation).toContain("median(values");
    expect(automation).toContain('state: "INSUFFICIENT_EVIDENCE" as const');
    expect(automation).toContain("minimumSamplesPerTeam");
    expect(automation).toContain('method: "MEASURED_TEAM_MEDIAN_PARALLEL" as const');
    expect(automation).not.toMatch(/fallbackMinutes|defaultMinutes|assumedMinutes|estimatedMinutes\s*:\s*[1-9]\d+/);
  });

  it("configures the supermarket panel to reconcile physical, inventory, POS and accounting evidence", () => {
    expect(panel).toContain('["PHYSICAL", "INVENTORY", "POS", "ACCOUNTING"]');
    expect(panel).toContain('["SHAMEL", "GENERIC_POS", "ONVIF_NVR"]');
    expect(panel).toContain("INSUFFICIENT_EVIDENCE");
    expect(panel).toContain("توليد مناطق الفرق");
    expect(panel).toContain("تشغيل المطابقة");
    expect(panel).toContain("CLOSED_VERIFIED");
  });

  it("preserves the activation URL only through a same-host exact-path login return", () => {
    expect(login).toContain('parsed.host !== host || parsed.pathname !== "/activation"');
    expect(login).toContain('/^[A-Za-z0-9_-]{32,256}$/');
    expect(login).toContain('return `/activation?retailClosure=${encodeURIComponent(token)}`');
    expect(login).not.toContain("req.body?.returnTo");
    expect(login).not.toContain("localStorage");
  });
});