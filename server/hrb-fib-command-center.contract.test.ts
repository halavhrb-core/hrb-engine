import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("HRB FIB sovereign command center", () => {
  it("keeps the execution engine behind the canonical owner surface instead of exposing technical internals", () => {
    const command = readFileSync(resolve(__dirname, "../client/src/pages/CommandCenter.tsx"), "utf8");
    const routes = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");

    expect(command).toContain("التنفيذ والأدلة التقنية تبقى خلف الكواليس");
    expect(command).toContain("القرارات العاجلة");
    expect(command).toContain("ما يحتاج قرارك");
    expect(command).toContain('/admin/platform-monitor');
    expect(command).toContain('/admin/subscription-control');
    expect(command).toContain('/admin/readiness-overview');
    expect(command).toContain('/admin/tenants');
    expect(command).toContain("blocked.slice(0, 5)");

    expect(routes).toContain('path="command"');
    expect(routes).not.toContain('path="fib"');
    expect(command).not.toContain("localStorage");

    for (const hidden of [
      "HRB FIB",
      "يكتشف",
      "يفهم",
      "يقرر",
      "ينفذ أو يصعّد",
      "المدفوعات والحذف والصلاحيات والنشر الحساس خلف بوابة الموافقة",
    ]) {
      expect(command).not.toContain(hidden);
    }
  });
});
