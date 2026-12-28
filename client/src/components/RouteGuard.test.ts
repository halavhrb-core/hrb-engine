import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { isPlatformOwnerRoute } from "@shared/platform-owner-routes";
import RouteGuard from "./RouteGuard";

const state = vi.hoisted(() => ({
  access: { isPlatformOwner: true, shell: "PLATFORM_OWNER" },
  route: { data: { allowed: false } } as { data?: { allowed: boolean }; isError?: boolean },
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({}),
    modules: {
      current: { useQuery: () => ({ data: { access: state.access, enabledModules: ["dashboard"] } }) },
      canAccessRoute: { useQuery: () => state.route },
      activateCurrentTenantModule: { useMutation: () => ({}) },
    },
  },
}));

function render(path: string, owner = true, route = { data: { allowed: false } } as typeof state.route) {
  state.access = { isPlatformOwner: owner, shell: owner ? "PLATFORM_OWNER" : "TENANT_ADMIN" };
  state.route = route;
  return renderToStaticMarkup(createElement(
    MemoryRouter, { initialEntries: [path] },
    createElement(RouteGuard, { moduleCode: "dashboard" }, "tenant-content"),
  ));
}

describe("wrong-workspace recovery", () => {
  it.each([
    ["/workspace", "/admin/platform"],
    ["/modules", "/admin/modules"],
    ["/activation", "/admin/tenants"],
    ["/onboarding/data", "/admin/tenants"],
    ["/integrations", "/admin/integrations"],
    ["/inventory/items", "/admin/tenants"],
    ["/retail/pos", "/admin/tenants"],
    ["/advisor", "/admin/agent-console"],
  ])("offers a scoped owner alternative on denied %s", (path, destination) => {
    const html = render(path + "/?tenantId=ignored#details");
    expect(html).toContain('href="' + destination + '"');
    expect(isPlatformOwnerRoute(destination)).toBe(true);
    expect(html).not.toContain("ignored");
    expect(html).not.toContain("tenant-content");
    expect(html).toContain("جلسة مستقلة");
    if (path === "/retail/pos") expect(html).toContain("كاشير");
  });

  it("does not offer owner shortcuts to tenants or when access verification failed", () => {
    const denied = render("/integrations", false);
    expect(denied).not.toContain("/admin/");
    expect(denied).not.toContain("tenant-content");
    const failure = render("/integrations", true, { isError: true });
    expect(failure).not.toContain("/admin/");
    expect(failure).not.toContain("tenant-content");
    expect(failure).toContain("تعذر التحقق من الصلاحية");
    expect(render("/integrations", false, { data: { allowed: true } })).toBe("tenant-content");
  });
});
