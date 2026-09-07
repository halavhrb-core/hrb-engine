import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("HRB FIB sovereign command center", () => {
  it("keeps FIB inside the canonical owner command surface and preserves approval boundaries", () => {
    const command = readFileSync(resolve(__dirname, "../client/src/pages/CommandCenter.tsx"), "utf8");
    const routes = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");

    expect(command).toContain("HRB FIB");
    expect(command).toContain("يكتشف");
    expect(command).toContain("يفهم");
    expect(command).toContain("يقرر");
    expect(command).toContain("ينفذ أو يصعّد");
    expect(command).toContain("المدفوعات والحذف والصلاحيات والنشر الحساس خلف بوابة الموافقة");
    expect(command).toContain('/admin/platform-monitor');
    expect(command).toContain('/admin/subscription-control');
    expect(command).toContain('/admin/activity-log');
    expect(routes).toContain('path="command"');
    expect(routes).not.toContain('path="fib"');
    expect(command).not.toContain("localStorage");
  });
});
