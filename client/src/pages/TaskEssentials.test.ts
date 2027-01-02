import { describe, expect, it } from "vitest";
import { essentialSections } from "./TaskEssentials";
import type { NavigationContext } from "../navigation/enterpriseNavigation";

const basic: NavigationContext = { enabledModules: ["dashboard"], permissions: ["dashboard"] };
const paths = (ctx: NavigationContext, query = "") =>
  essentialSections(ctx, query).flatMap(section => section.rows.map(row => row.path));

describe("Madar daily tasks", () => {
  it("retains the actual task inbox and shared customer tools for a basic workspace", () => {
    expect(paths(basic)).toEqual(["/tasks", "/advisor", "/workspace", "/smart-capture", "/support"]);
  });
  it("requires both grants and active modules, even when searching", () => {
    const ctx: NavigationContext = {
      enabledModules: ["dashboard", "accounting", "integrations"],
      permissions: ["dashboard", "inventory", "integrations"],
    };
    expect(paths(ctx, "فواتير")).toEqual([]);
    expect(paths(ctx, "المخزون")).toEqual([]);
    expect(paths(ctx, "المكونات")).toEqual(["/integrations"]);
    expect(paths(ctx, "التكاملات")).toEqual(["/integrations"]);
    expect(paths(ctx, "  اليَاس  ")).toEqual(["/advisor"]);
    expect(paths({ ...ctx, permissions: ["accounting", "dashboard"] }, "فواتير")).toContain("/accounting/invoices");
  });
  it("keeps the two shells separate and never grants links from a URL entered as search", () => {
    const admin: NavigationContext = { enabledModules: ["dashboard", "admin"], permissions: ["*"], role: "admin" };
    expect(paths({ ...admin, isPlatformOwner: true })).toEqual([]);
    expect(paths(admin).some(path => path.startsWith("/admin"))).toBe(false);
    expect(paths(admin, "/admin/platform")).toEqual([]);
    expect(paths({ ...basic, permissions: [] })).toEqual([]);
  });
});
