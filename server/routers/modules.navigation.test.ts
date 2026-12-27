import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { navigationProcedure, protectedProcedure, router } from "../_core/trpc";
import { modulesRouter } from "./modules";

const select = vi.hoisted(() => vi.fn(() => { throw new Error("tenant read"); }));
vi.mock("../db", () => ({ getDb: async () => ({ select }) }));
const api = router({
  modules: modulesRouter,
  tenantData: protectedProcedure.query(() => true),
  other: navigationProcedure.query(() => true),
});
function caller(id = 31, tenantId = "platform", status = "active") {
  return api.createCaller({ user: { id, role: "admin", tenantId, status } } as TrpcContext);
}
beforeEach(() => {
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", "31");
  select.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("Madar navigation through the mounted router", () => {
  it("loads the platform shell without granting access to tenant data", async () => {
    const owner = caller();
    const shell = await owner.modules.current();
    expect(shell.access).toMatchObject({ isPlatformOwner: true, shell: "PLATFORM_OWNER" });
    expect(shell.tenant.id).toBe("platform");
    expect((await owner.modules.canAccessRoute({ route: "/admin/platform" })).allowed).toBe(true);
    expect((await owner.modules.canAccessRoute({ route: "/admin/agent-console" })).allowed).toBe(true);
    expect((await owner.modules.canAccessRoute({ route: "/customers" })).allowed).toBe(false);
    await expect(owner.tenantData()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(owner.other()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(select).not.toHaveBeenCalled();
  });
  it("rejects missing users, invalid owner scope and inactive accounts", async () => {
    await expect(api.createCaller({ user: null } as TrpcContext).modules.current())
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
    for (const client of [caller(32), caller(31,"company"), caller(31,"platform","suspended")]) {
      await expect(client.modules.current()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(select).not.toHaveBeenCalled();
  });
  it("never grants a tenant administrator platform navigation", async () => {
    const tenant = caller(32,"business-a");
    expect((await tenant.modules.canAccessRoute({ route: "/admin/platform" })).allowed).toBe(false);
    expect((await tenant.modules.canAccessRoute({ route: "/admin/agent-console" })).allowed).toBe(false);
    await expect(tenant.modules.listTenants()).rejects.toMatchObject({code:"FORBIDDEN"});
  });
});
