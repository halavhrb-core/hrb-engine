import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { platformObserverRouter } from "./platformObserver";
const stubs = vi.hoisted(() => ({
  read: vi.fn(() => ({ tasks: [], overall_progress_percent: 0 })),
  inspect: vi.fn((scope: string) => ({ scope })),
}));
vi.mock("../services/platformObserver", () => ({
  readObserverOverview: stubs.read,
  inspectPlatform: stubs.inspect,
}));
function caller(changes: Record<string, unknown> | null = {}) {
  const user = changes === null ? null : { id: 31, role: "admin", status: "active", tenantId: "platform", ...changes };
  return platformObserverRouter.createCaller({ user } as TrpcContext);
}
beforeEach(() => { vi.stubEnv("PLATFORM_OWNER_USER_IDS", "31"); vi.clearAllMocks(); });
afterEach(() => vi.unstubAllEnvs());
describe("Madar platform observer", () => {
  it("reads the ledger and inspection for an active platform owner without tenant membership", async () => {
    await expect(caller().overview()).resolves.toEqual({ tasks: [], overall_progress_percent: 0 });
    await expect(caller().inspect({ scope: "deployment" })).resolves.toEqual({ scope: "deployment" });
    expect(stubs.read).toHaveBeenCalledOnce();
    expect(stubs.inspect).toHaveBeenCalledOnce();
  });
  it.each([null, { id: 32 }, { tenantId: "business-a" }, { tenantId: null }, { status: "suspended" }, { role: "user" }, { isCron: true }])(
    "rejects non-owner or invalid platform scope %j before source reads", async changes => {
      await expect(caller(changes).overview()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(changes).inspect({ scope: "all" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(stubs.read).not.toHaveBeenCalled();
      expect(stubs.inspect).not.toHaveBeenCalled();
    },
  );
});
