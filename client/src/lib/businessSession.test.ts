import { afterEach, describe, expect, it, vi } from "vitest";
import { endBusinessSession, sessionIdentity, watchBusinessSession } from "./businessSession";

const user = { id: 42, role: "user", status: "active", tenantId: "one", tenantRole: "reader" };
const key = sessionIdentity(user)!;
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Business tab identity", () => {
  it("distinguishes changes of principal, tenant, role and status", () => {
    for (const change of [{ id: 43 }, { tenantId: "two" }, { role: "admin" },
      { tenantRole: "admin" }, { isPlatformOwner: true }, { isPlatformSupport: true }]) {
      expect(sessionIdentity({ ...user, ...change })).not.toBe(key);
    }
    expect(sessionIdentity({ ...user, status: "suspended" })).toBeNull();
    expect(sessionIdentity(null)).toBeNull();
  });

  it.each([
    [null, true, "/login"],
    [user, false, "/login"],
    [{ ...user, tenantId: "two" }, true, "/"],
    [user, true, null],
  ] as const)("masks a previous tab and checks the fresh session before showing it", async (data, isSuccess, path) => {
    const tab = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
    const body = { hidden: false, inert: false };
    vi.stubGlobal("window", tab);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false, body }));
    const verify = vi.fn(async () => ({ data, isSuccess }));
    const reset = vi.fn();
    const stop = watchBusinessSession(key, verify, reset);
    tab.dispatchEvent(new Event("focus"));
    tab.dispatchEvent(new Event("focus"));
    expect(body.inert).toBe(true);
    expect(body.hidden).toBe(true);
    await Promise.resolve();
    expect(verify).toHaveBeenCalledOnce();
    if (path) expect(reset).toHaveBeenCalledWith(path);
    else expect(reset).not.toHaveBeenCalled();
    expect(body.hidden).toBe(Boolean(path));
    stop();
    tab.dispatchEvent(new Event("focus"));
    expect(verify).toHaveBeenCalledOnce();
  });

  it("requires refresh-cookie revocation and canonical cookie clearance via one endpoint", async () => {
    const request = vi.fn().mockResolvedValueOnce(Response.json({success:true}))
      .mockResolvedValueOnce(Response.json({success:false}))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", request);
    await endBusinessSession();
    expect(request).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({
      method: "POST", credentials: "include", redirect: "error", cache: "no-store", headers: { "X-HRB-Logout": "1" },
    }));
    await expect(endBusinessSession()).rejects.toThrow();
    await expect(endBusinessSession()).rejects.toThrow();
  });
});
