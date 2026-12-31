import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "../../drizzle/schema";
import { attachTenantMembership } from "./tenantMembership";

const execute = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: async () => ({ execute }) }));
const account = { id: 43, role: "admin", openId: "fixture", status: "active", tenantId: "org-a" } as User;
const link = { tenant_id: "org-a", tenant_role: "owner", is_active: true };

afterEach(() => { vi.unstubAllEnvs(); execute.mockReset(); });
describe("Madar tenant membership", () => {
  it("requires an active membership of the same institution on each request", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "44");
    vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "");
    execute.mockResolvedValueOnce({ rows: [link] });
    expect(await attachTenantMembership(account)).toMatchObject({ tenantId: "org-a", tenantRole: "owner" });
    for (const rows of [[], [link, link], [{ ...link, tenant_id: "org-b" }],
      [{ ...link, is_active: false }], [{ ...link, is_active: null }]]) {
      execute.mockResolvedValueOnce({ rows });
      await expect(attachTenantMembership(account)).rejects.toThrow();
    }
    execute.mockRejectedValueOnce(new Error("unavailable"));
    await expect(attachTenantMembership(account)).rejects.toThrow();
  });

  it("does not grant a tenant to a platform owner or preserve a suspended account", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(account.id));
    expect(await attachTenantMembership(account)).toMatchObject({tenantId: "platform", tenantRole: null});
    await expect(attachTenantMembership({...account,status:"suspended"})).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });
});
