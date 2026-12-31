import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "@shared/const";
import { authRouter } from "./router";

const stub = vi.hoisted(() => ({
  ready: vi.fn(), start: vi.fn(), finish: vi.fn(), verify: vi.fn(),
  createSession: vi.fn(), createToken: vi.fn(), audit: vi.fn(), select: vi.fn(),
}));
vi.mock("./phoneLogin", () => ({ phoneReady: stub.ready, startPhone: stub.start, finishPhone: stub.finish }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: stub.audit }));
vi.mock("../_core/sdk", () => ({ sdk: { verifySession: stub.verify, createSessionToken: stub.createToken } }));
vi.mock("../_core/cookies", () => ({ getSessionCookieOptions: () => ({ httpOnly: true, secure: true }) }));
vi.mock("./sessions", () => ({ createSession: stub.createSession }));
vi.mock("./rbac", () => ({}));
vi.mock("./otp", () => ({}));
vi.mock("./oauth-adapters", () => ({}));
vi.mock("../db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: stub.select }) }) }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  }),
}));

const origin = "https://hrb.it.com";
const user = { id: 72, tenantId: "unit-tenant", name: "Unit", openId: "unit", role: "user" };
async function post(path: string, site = origin, json = true) {
  const layer = authRouter.stack.find(entry => entry.route?.path === "/phone/" + path);
  const handler = layer?.route?.stack[0].handle;
  if (!handler) throw new Error("missing route");
  const req = {
    get: (key: string) => key === "origin" ? site : undefined, is: () => json,
    headers: {}, protocol: "https", ip: "192.0.2.42", cookies: { [COOKIE_NAME]: "signed-cookie" },
    body: { userId: 999, phone: "0500000000", code: "0432", challenge: "test-request-id" },
  };
  const res = {
    set: vi.fn(), cookie: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(),
  };
  await (handler as Function)(req, res);
  return res;
}
beforeEach(() => {
  vi.stubEnv("PUBLIC_APP_URL", origin);
  stub.ready.mockResolvedValue(true);
  stub.select.mockResolvedValue([user]);
  stub.verify.mockResolvedValue({ openId: user.openId });
  stub.start.mockResolvedValue("test-request-id");
  stub.finish.mockResolvedValue(user.id);
  stub.createSession.mockResolvedValue({ refreshToken: "private-refresh" });
  stub.createToken.mockResolvedValue("private-token");
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
describe("Phone API access", () => {
  it("blocks other origins, non-JSON requests and disabled configuration", async () => {
    expect((await post("request", "https://example.invalid")).status).toHaveBeenCalledWith(403);
    expect((await post("request", origin, false)).status).toHaveBeenCalledWith(403);
    stub.ready.mockResolvedValue(false);
    expect((await post("request")).status).toHaveBeenCalledWith(503);
    expect(stub.start).not.toHaveBeenCalled();
  });
  it("rejects an expired binding window even with a body userId", async () => {
    stub.verify.mockResolvedValue(null);
    for (const path of ["link/request", "link/verify"]) {
      expect((await post(path)).status).toHaveBeenCalledWith(403);
    }
    expect(stub.verify).toHaveBeenCalledWith("signed-cookie", true);
    expect(stub.start).not.toHaveBeenCalled();
    expect(stub.finish).not.toHaveBeenCalled();
  });
  it("derives the binding from the session and issues no new cookies", async () => {
    expect((await post("link/request")).status).toHaveBeenCalledWith(202);
    expect(stub.start).toHaveBeenCalledWith("+966500000000", "192.0.2.42", user.id);
    const res = await post("link/verify");
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(res.cookie).not.toHaveBeenCalled();
    expect(stub.createSession).not.toHaveBeenCalled();
    expect(JSON.stringify(stub.audit.mock.calls)).not.toContain("500000000");
  });
  it("requires a valid check and a still-active account before issuing cookies", async () => {
    stub.finish.mockResolvedValueOnce(null);
    expect((await post("verify")).status).toHaveBeenCalledWith(401);
    stub.select.mockResolvedValueOnce([]);
    expect((await post("verify")).status).toHaveBeenCalledWith(401);
    expect(stub.createSession).not.toHaveBeenCalled();
    const res = await post("verify");
    expect(res.cookie).toHaveBeenCalledTimes(2);
    expect(res.json).toHaveBeenCalledWith({ success: true, redirectTo: "/dashboard" });
    expect(stub.createToken).toHaveBeenCalledWith("unit", expect.objectContaining({ primaryLogin: false }));
  });
});
