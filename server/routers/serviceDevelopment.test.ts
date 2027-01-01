import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceDevelopmentRouter } from "./serviceDevelopment";
import { DEVELOPMENT_SERVICES } from "../services/developmentServices";

function caller(user: { id: number; role: string } | null) {
  return serviceDevelopmentRouter.createCaller({ user } as any);
}
afterEach(() => vi.unstubAllEnvs());
describe("owner-only unfinished services", () => {
  it.each([null, { id: 9, role: "admin" }, { id: 7, role: "employee" }])("denies an anonymous user, tenant admin and non-admin owner id", async user => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "7");
    await expect(caller(user).list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(user).detail({ id: "capability-23" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("shows the verified platform owner the unfinished inventory without release permission", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "7");
    const result = await caller({ id: 7, role: "admin" }).list();
    expect(result.visibility).toBe("PLATFORM_OWNER_ONLY");
    expect(result.publication).toBe("BLOCKED_UNTIL_VERIFIED_RELEASE");
    expect(result.services).toHaveLength(35);
    expect(result.services.every(service => !service.customerVisible && !service.customerExecutable)).toBe(true);
    expect(new Set(result.services.map(service => service.id)).size).toBe(result.services.length);
    expect(DEVELOPMENT_SERVICES.find(service => service.id === "capability-23")?.priority).toBe("P0");
  });
  it.each(["madar-stores", "madar-stores-neighborhood"])("keeps %s in owner planning only", async id => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "7");
    const detail = await caller({ id: 7, role: "admin" }).detail({ id });
    expect(detail).toMatchObject({
      id, moduleKey: "madar_stores", priority: "P0", status: "PLANNED",
      customerVisible: false, customerExecutable: false,
    });
    await expect(caller({ id: 9, role: "admin" }).detail({ id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("rejects a missing service instead of inventing readiness", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "7");
    await expect(caller({ id: 7, role: "admin" }).detail({ id: "unknown" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("fails closed even for an admin when the owner list is empty", async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "");
    await expect(caller({ id: 7, role: "admin" }).list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
