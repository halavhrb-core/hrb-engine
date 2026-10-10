import { afterEach, describe, expect, it, vi } from "vitest";
import { ownerMaintenanceRouter } from "./ownerMaintenance";
afterEach(() => vi.unstubAllEnvs());
describe("maintenance owner boundary", () => {
  it.each([null, { id: 991, role: "admin", tenantId: "test-tenant" }, { id: 990, role: "employee", tenantId: "test-tenant" }])("rejects non-owner access before business reads or writes", async user => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "990");
    const caller = ownerMaintenanceRouter.createCaller({ user } as never);
    await expect(caller.readiness()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.listAssets()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.generateDue()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("requires an authenticated tenant for owner business operations", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "990");
    const caller = ownerMaintenanceRouter.createCaller({ user: { id: 990, role: "admin" } } as never);
    await expect(caller.listAssets()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
