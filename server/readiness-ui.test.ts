import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readiness = readFileSync(resolve(__dirname, "../client/src/pages/ReadinessPage.tsx"), "utf8");

describe("evidence-backed readiness UI", () => {
  it("reads the canonical task ledger through the owner observer", () => {
    expect(readiness).toContain("trpc.platformObserver.overview.useQuery");
    expect(readiness).toContain("overview.data.tasks");
    expect(readiness).toContain("evidence_links");
    expect(readiness).toContain("blockers");
  });

  it("does not contain the former hardcoded readiness inventories", () => {
    expect(readiness).not.toContain("const SECTORS");
    expect(readiness).not.toContain("const INTEGRATIONS");
    expect(readiness).not.toContain("const AXES");
    expect(readiness).not.toContain("جاهزية الإطلاق التجاري");
  });

  it("states that task progress is not a production launch claim", () => {
    expect(readiness).toContain("ليس تصريح إطلاق أو قبول بيانات حقيقية");
    expect(readiness).toContain("لا تعتبر وجود واجهة أو اسم خدمة أو نسبة ثابتة دليلاً");
  });
});
