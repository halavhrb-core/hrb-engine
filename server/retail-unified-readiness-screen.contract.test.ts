import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const operations = readFileSync(new URL("../client/src/pages/retail/RetailOperationsPage.tsx", import.meta.url), "utf8");
const readiness = readFileSync(new URL("../client/src/pages/retail/RetailUnifiedReadinessPanel.tsx", import.meta.url), "utf8");
const visual = readFileSync(new URL("../client/src/pages/retail/RetailVisualControlPanel.tsx", import.meta.url), "utf8");
const partner = readFileSync(new URL("../client/src/pages/retail/RetailPartnerAccessPanel.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");

describe("single-screen supermarket sovereign readiness", () => {
  it("keeps closure, readiness, zero-touch visual control and partner access in /retail/operations", () => {
    expect(operations).toContain('import RetailClosurePanel from "./RetailClosurePanel"');
    expect(operations).toContain('import RetailUnifiedReadinessPanel from "./RetailUnifiedReadinessPanel"');
    expect(operations).toContain('import RetailVisualControlPanel from "./RetailVisualControlPanel"');
    expect(operations).toContain('import RetailPartnerAccessPanel from "./RetailPartnerAccessPanel"');
    expect(operations).toContain("<RetailUnifiedReadinessPanel owner={owner} closureId={closureId} />");
    expect(operations).toContain("<RetailClosurePanel owner={owner} />");
    expect(operations).toContain("<RetailVisualControlPanel closureId={closureId} />");
    expect(operations).toContain("<RetailPartnerAccessPanel />");
    expect(app).toContain('path="retail/operations" element={<RetailOperationsPage />}');
    expect(app).not.toMatch(/path="retail\/(?:visual-control|partner-access|closure-readiness)"/);
  });

  it("derives READY_FOR_VERIFIED_CLOSE from live server gates instead of a hard-coded badge", () => {
    expect(readiness).toContain("summary.data?.canClose");
    expect(readiness).toContain("ownerAlerts.useQuery");
    expect(readiness).toContain("captureQueue.useQuery");
    expect(readiness).toContain("partnerAccess.listKeys.useQuery");
    expect(readiness).toContain('code: "READY_FOR_VERIFIED_CLOSE"');
    expect(readiness).toContain("closureGates && visualReady && partnerSurfaceReady");
    expect(readiness).toContain("Fail-Closed");
    expect(readiness).not.toMatch(/const\s+readyForClose\s*=\s*true/);
  });

  it("shows terminal CLOSED_VERIFIED separately from readiness to close", () => {
    expect(readiness).toContain('sessionStatus === "CLOSED_VERIFIED"');
    expect(readiness).toContain('code: "CLOSED_VERIFIED"');
    expect(readiness).toContain('code: "READY_FOR_VERIFIED_CLOSE"');
  });

  it("keeps visual onboarding finite and metadata-only", () => {
    expect(visual).toContain("scheduleInitialInventoryCapture");
    expect(visual).toContain("issueInventoryPass(1)");
    expect(visual).toContain("issueInventoryPass(2)");
    expect(visual).toContain("لا يوجد تصوير بشري دوري");
    expect(visual).toContain("Metadata + hashes فقط");
    expect(visual).not.toMatch(/video_url|stream_url|rtsp:\/\//i);
  });

  it("keeps developer access on HRB partner scopes without finalize/payment/write-back", () => {
    expect(partner).toContain("retail_closure:tasks:read");
    expect(partner).toContain("retail_closure:observations:write");
    expect(partner).toContain("retail_closure:connector_health:SHAMEL");
    expect(partner).toContain("لا يستطيع الإقفال النهائي أو الدفع أو الكتابة على المصدر");
    expect(partner).not.toMatch(/scopeOptions[\s\S]{0,2000}(?:finalize|payment|write-back)/i);
  });
});
