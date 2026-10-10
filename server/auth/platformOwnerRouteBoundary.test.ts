import { afterEach, describe, expect, it } from "vitest";
import { checkRouteAccess } from "./rbac";

const originalOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;

afterEach(() => {
  if (originalOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS;
  else process.env.PLATFORM_OWNER_USER_IDS = originalOwnerIds;
});

describe("platform owner route boundary", () => {
  it("allows the platform owner only into explicit global control-plane routes", async () => {
    process.env.PLATFORM_OWNER_USER_IDS = "9001";

    await expect(checkRouteAccess("admin", "/admin/platform", "default", 9001)).resolves.toBe(true);
    await expect(checkRouteAccess("admin", "/admin/integrations", "default", 9001)).resolves.toBe(true);
    await expect(checkRouteAccess("admin", "/admin/modules", "default", 9001)).resolves.toBe(true);
    await expect(checkRouteAccess("admin", "/settings/ai-providers", "default", 9001)).resolves.toBe(true);

    await expect(checkRouteAccess("admin", "/", "default", 9001)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/admin", "default", 9001)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/admin/users", "default", 9001)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/crm", "default", 9001)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/accounting", "default", 9001)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/logistics/shipments", "default", 9001)).resolves.toBe(false);
  });

  it("does not let a tenant administrator cross into the global owner control plane", async () => {
    process.env.PLATFORM_OWNER_USER_IDS = "9001";

    await expect(checkRouteAccess("admin", "/admin", "tenant-a", 77)).resolves.toBe(true);
    await expect(checkRouteAccess("admin", "/admin/users", "tenant-a", 77)).resolves.toBe(true);
    await expect(checkRouteAccess("admin", "/admin/platform", "tenant-a", 77)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/admin/integrations", "tenant-a", 77)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/admin/modules", "tenant-a", 77)).resolves.toBe(false);
    await expect(checkRouteAccess("admin", "/command", "tenant-a", 77)).resolves.toBe(false);
  });
});
