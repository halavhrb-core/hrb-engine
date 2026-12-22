import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authRouter } from "./router";
import { GoogleOAuth } from "./oauth-adapters";

const stub = vi.hoisted(() => ({
  select: vi.fn(), write: vi.fn(), returning: vi.fn(), token: vi.fn(),
  session: vi.fn(), exchange: vi.fn(), verify: vi.fn(),
}));
vi.mock("../db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: stub.select }) }) }),
    update: () => ({ set: stub.write }),
  }),
}));
vi.mock("./sessions", () => ({ createSession: stub.session }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("../_core/sdk", () => ({ sdk: { createSessionToken: stub.token } }));
vi.mock("../_core/cookies", () => ({ getSessionCookieOptions: () => ({ secure: true }) }));
vi.mock("./otp", () => ({}));
vi.mock("./phoneLogin", () => ({}));
vi.mock("./rbac", () => ({}));
vi.mock("jose", () => ({ createRemoteJWKSet: vi.fn(), jwtVerify: stub.verify }));
vi.mock("./oauth-adapters", async (importOriginal) => ({
  ...await importOriginal<typeof import("./oauth-adapters")>(),
  googleOAuth: { loginOrigin: "https://hrb.it.com", handleCallback: stub.exchange },
}));

const email = "account@unit.invalid";
const identity = { provider: "google", providerId: "unit-sub", email, googleAuthoritativeEmail: true };
const user = { id: 33, openId: "unit", role: "user", email, status: "active", oauthProvider: null, oauthProviderId: null };
const linked = { ...user, oauthProvider: "google", oauthProviderId: "unit-sub" };
const transaction = { state: "unit-state", codeVerifier: "a".repeat(43), provider: "google", origin: "https://hrb.it.com" };

async function callback(change = {}, host = "hrb.it.com") {
  const handler = authRouter.stack.find(entry => entry.route?.path === "/callback/:provider")?.route?.stack[0].handle;
  if (!handler) throw new Error("missing callback");
  const req = {
    params: { provider: "google" }, protocol: "https", headers: {}, get: () => host, ip: "192.0.2.12",
    query: { state: transaction.state, code: "unit-code" },
    cookies: { oauth_state: JSON.stringify({ ...transaction, ...change }) },
  };
  const res = { redirect: vi.fn(), cookie: vi.fn(), clearCookie: vi.fn() };
  await (handler as Function)(req, res);
  return res;
}
beforeEach(() => {
  stub.exchange.mockResolvedValue(identity);
  stub.write.mockReturnValue({ where: () => ({ returning: stub.returning }) });
  stub.returning.mockResolvedValue([linked]);
  stub.session.mockResolvedValue({ refreshToken: "unit-refresh" });
  stub.token.mockResolvedValue("unit-token");
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Google identity binding", () => {
  it("rejects mismatched origin, host, state, verifier or provider before exchange", async () => {
    for (const change of [{ origin: "https://other.invalid" }, { provider: "apple" }, { state: "" }, { codeVerifier: "" }]) {
      expect((await callback(change)).redirect).toHaveBeenCalledWith("/?auth_error=state_mismatch");
    }
    expect((await callback({}, "other.invalid")).redirect).toHaveBeenCalledWith("/?auth_error=state_mismatch");
    expect(stub.exchange).not.toHaveBeenCalled();
  });
  it("binds only one active unbound account with authoritative mail", async () => {
    stub.select.mockResolvedValueOnce([]).mockResolvedValueOnce([user]);
    expect((await callback()).redirect).toHaveBeenCalledWith("/dashboard");
    expect(stub.write).toHaveBeenCalledWith(expect.objectContaining({ oauthProvider: "google", oauthProviderId: "unit-sub" }));
    expect(stub.session).toHaveBeenCalledOnce();
  });
  it("rejects conflicting subjects, other providers, disabled and ambiguous matches", async () => {
    for (const matches of [[user, user], [{ ...user, status: "disabled" }], [{ ...linked, oauthProviderId: "old" }],
      [{ ...linked, oauthProvider: "microsoft" }], [], [{ ...user, oauthProviderId: "partial" }]]) {
      stub.select.mockResolvedValueOnce([]).mockResolvedValueOnce(matches);
      expect((await callback()).redirect).toHaveBeenCalledWith("/?auth_error=account_not_provisioned");
    }
    expect(stub.write).not.toHaveBeenCalled();
    expect(stub.session).not.toHaveBeenCalled();
  });
  it("does not rely on an external mailbox for linking or replace a racing binding", async () => {
    stub.select.mockResolvedValueOnce([]);
    stub.exchange.mockResolvedValueOnce({ ...identity, googleAuthoritativeEmail: false });
    await callback();
    expect(stub.write).not.toHaveBeenCalled();
    stub.select.mockResolvedValueOnce([]).mockResolvedValueOnce([user]);
    stub.returning.mockResolvedValueOnce([]);
    expect((await callback()).cookie).not.toHaveBeenCalled();
    expect(stub.session).not.toHaveBeenCalled();
  });
  it("uses the stable linked subject even for an external address", async () => {
    stub.select.mockResolvedValueOnce([linked]);
    stub.exchange.mockResolvedValueOnce({ ...identity, googleAuthoritativeEmail: false });
    expect((await callback()).redirect).toHaveBeenCalledWith("/dashboard");
    expect(stub.select).toHaveBeenCalledTimes(1);
    expect(stub.write.mock.calls[0][0]).not.toHaveProperty("oauthProvider");
  });
  it("requires Gmail or the verified Workspace domain for first linking", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "unit");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "unit");
    vi.stubEnv("APP_URL", transaction.origin);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id_token: "unit" })));
    for (const [address, hd, expected] of [[email, "unit.invalid", true], [email, undefined, false],
      [email, "other.invalid", false], ["unit@gmail.com", undefined, true]]) {
      stub.verify.mockResolvedValueOnce({ payload: { sub: "unit", email: address, hd, email_verified: true } });
      const result = await new GoogleOAuth().handleCallback("code", transaction.codeVerifier);
      expect(result.googleAuthoritativeEmail).toBe(expected);
    }
  });
});
