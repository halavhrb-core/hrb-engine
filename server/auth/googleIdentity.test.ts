import { INDIVIDUAL_TERMS_VERSION } from "@shared/individualAccount";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import cookieParser from "cookie-parser";
import express from "express";
import { PgDialect } from "drizzle-orm/pg-core";
import { SignJWT, exportJWK, generateKeyPair, type JWK, type JWTPayload } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const stub = vi.hoisted(() => ({
  select: vi.fn(), update: vi.fn(), execute: vi.fn(), session: vi.fn(),
  token: vi.fn(), provision: vi.fn(), jwk: {} as JWK,
}));
vi.mock("../db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: stub.select }) }) }),
    update: () => ({ set: stub.update }),
    transaction: (fn: Function) => fn({ execute: stub.execute }),
  }),
}));
vi.mock("./sessions", () => ({ createSession: stub.session }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("../_core/sdk", () => ({ sdk: { createSessionToken: stub.token } }));
vi.mock("../_core/subscriberProvisioning", async importOriginal => ({
  ...await importOriginal<typeof import("../_core/subscriberProvisioning")>(),
  provisionVerifiedSubscriber: stub.provision,
}));
vi.mock("./otp", () => ({}));
vi.mock("./phoneLogin", () => ({}));
vi.mock("./rbac", () => ({}));
// Only key discovery is local. jose performs real RS256 signature and claim checks.
vi.mock("jose", async importOriginal => {
  const jose = await importOriginal<typeof import("jose")>();
  return { ...jose, createRemoteJWKSet: () => jose.createLocalJWKSet({ keys: [stub.jwk] }) };
});

const origin = "https://hrb.it.com";
const clientId = "12345-abc.apps.googleusercontent.com";
const user = {
  id: 33, openId: "unit", role: "user", status: "active", email: "owner@unit.invalid",
  oauthProvider: "google", oauthProviderId: "unit-sub",
};
let base: string;
let server: Server;
let signer: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

beforeAll(async () => {
  for (const [key, value] of Object.entries({
    APP_URL: origin, HRB_APP_SCOPE: "business", VITE_HRB_APP_SCOPE: "business",
    HRB_GOOGLE_IDENTITY_ENABLED: "true", JWT_SECRET: "x".repeat(48),
    GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: "",
  })) vi.stubEnv(key, value);
  const pair = await generateKeyPair("RS256");
  signer = pair.privateKey;
  stub.jwk = { ...await exportJWK(pair.publicKey), kid: "unit-key", alg: "RS256" };
  const { authRouter } = await import("./router");
  const app = express();
  app.use(express.json(), cookieParser(), (req, _res, next) => {
    // The loopback listener stands in for the HTTPS load balancer.
    req.headers.host = "hrb.it.com";
    req.headers["x-forwarded-proto"] = "https";
    next();
  });
  app.use("/api/auth", authRouter);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/auth";
});
afterAll(async () => {
  vi.unstubAllEnvs();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
});
beforeEach(() => {
  vi.resetAllMocks();
  stub.select.mockResolvedValue([user]);
  stub.update.mockReturnValue({ where: () => ({ returning: async () => [user] }) });
  stub.execute.mockResolvedValue({ rows: [] });
  stub.session.mockResolvedValue({ refreshToken: "unit-refresh" });
  stub.token.mockResolvedValue("unit-session");
  stub.provision.mockResolvedValue({ openId: "new", name: "Owner", redirectTo: "/subscriber" });
});

type Intent = "login" | "signup";
function post(path: string, body: object, cookie = "", headers: Record<string, string> = {}) {
  return fetch(base + "/google/" + path, {
    method: "POST", redirect: "manual", body: JSON.stringify(body),
    headers: { Origin: origin, "Content-Type": "application/json", "X-HRB-Google": "1", Cookie: cookie, ...headers },
  });
}
async function challenge(intent: Intent = "login") {
  const res = await post("challenge", { intent });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toContain("no-store");
  const data = await res.json();
  expect(data).toMatchObject({ clientId, expiresIn: 600, nonce: expect.any(String) });
  const cookies = res.headers.getSetCookie().filter(value => value.includes("Max-Age=600"));
  expect(cookies).toHaveLength(1);
  for (const flag of ["HttpOnly", "Secure", "SameSite=Strict"]) expect(cookies[0]).toContain(flag);
  return { intent, nonce: data.nonce as string, cookie: cookies[0].split(";")[0] };
}
async function sign(nonce: string, patch: JWTPayload = {}, key = signer) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: "https://accounts.google.com", aud: clientId, sub: user.oauthProviderId,
    iat: now, exp: now + 600, nonce, name: "Owner", email: user.email,
    email_verified: true, hd: "unit.invalid", ...patch,
  }).setProtectedHeader({ alg: "RS256", kid: "unit-key" }).sign(key);
}
function expectNoSession() {
  expect(stub.update).not.toHaveBeenCalled();
  expect(stub.session).not.toHaveBeenCalled();
  expect(stub.token).not.toHaveBeenCalled();
  expect(stub.provision).not.toHaveBeenCalled();
}

describe("Madar Google Identity Services", () => {
  it("disables this flow outside the Business scope", async () => {
    vi.stubEnv("HRB_APP_SCOPE", "office");
    try {
      const status = await (await fetch(base + "/providers")).json();
      expect(status.google.configured).toBe(false);
      expect((await post("challenge", { intent: "login" })).status).toBe(503);
    } finally {
      vi.stubEnv("HRB_APP_SCOPE", "business");
    }
  });
  it("advertises identity mode and signs in a linked subscriber without creating an account", async () => {
    const status = await (await fetch(base + "/providers")).json();
    expect(status.google).toMatchObject({ configured: true, mode: "identity" });
    const { nonce, cookie, intent } = await challenge();
    const res = await post("credential", { intent, credential: await sign(nonce) }, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ redirectTo: "/dashboard" });
    expect(res.headers.get("set-cookie")).toContain("app_session_id=unit-session");
    expect(stub.session).toHaveBeenCalledOnce();
    expect(stub.provision).not.toHaveBeenCalled();
  });
  it("provisions only explicit signup and uses the signed identity, never client-supplied account fields", async () => {
    const { nonce, cookie, intent } = await challenge("signup");
    const res = await post("credential", {
      intent, credential: await sign(nonce), businessName: "  Test   Business  ",
      termsAccepted: true, termsVersion: TRIAL_TERMS_VERSION,
      email: "other@unit.invalid", providerId: "other", role: "admin",
    }, cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ redirectTo: "/subscriber" });
    expect(stub.provision).toHaveBeenCalledExactlyOnceWith({
      provider: "google", providerId: user.oauthProviderId, email: user.email,
      ownerName: "Owner", businessName: "Test Business",
      trialAcceptance: { accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt: expect.any(String) },
    });
    expect(res.headers.get("set-cookie")).toContain("app_session_id=unit-session");
    expect(stub.select).not.toHaveBeenCalled();
  });
  it("uses the verified Google subject to open a personal workspace without an organization", async () => {
    const { nonce, cookie, intent } = await challenge("signup");
    const res = await post("credential", {
      intent, credential: await sign(nonce), accountType: "individual", profession: "supervisor",
      termsAccepted: true, termsVersion: INDIVIDUAL_TERMS_VERSION, role: "admin", tenantId: "platform",
    }, cookie);
    expect(res.status).toBe(200);
    expect(stub.provision).toHaveBeenCalledExactlyOnceWith({
      provider: "google", providerId: user.oauthProviderId, email: user.email,
      ownerName: "Owner", businessName: "مساحة شخصية · مشرف",
      trialAcceptance: { accepted: true, accountType: "individual", profession: "supervisor",
        version: INDIVIDUAL_TERMS_VERSION, acceptedAt: expect.any(String) },
    });
  });
  it("does not create an account with verified Google identity alone", async () => {
    const { nonce, cookie, intent } = await challenge("signup");
    const res = await post("credential", { intent, credential: await sign(nonce), businessName: "Example" }, cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "TRIAL_TERMS_REQUIRED" });
    expect(stub.provision).not.toHaveBeenCalled();
  });
  it("requires a business name for signup", async () => {
    const { nonce, cookie, intent } = await challenge("signup");
    expect((await post("credential", { intent, credential: await sign(nonce) }, cookie)).status).toBe(400);
    expectNoSession();
  });
  it("does not turn an unknown login into registration", async () => {
    stub.select.mockResolvedValue([]);
    const { nonce, cookie, intent } = await challenge();
    const res = await post("credential", { intent, credential: await sign(nonce) }, cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "account_not_provisioned" });
    expectNoSession();
  });
  it("does not turn duplicate registration into a login", async () => {
    const { SubscriberProvisioningError } = await import("../_core/subscriberProvisioning");
    stub.provision.mockRejectedValueOnce(new SubscriberProvisioningError("ACCOUNT_ALREADY_EXISTS", 409, "duplicate"));
    const { nonce, cookie, intent } = await challenge("signup");
    const res = await post("credential", { intent, credential: await sign(nonce), businessName: "Test", termsAccepted: true, termsVersion: TRIAL_TERMS_VERSION }, cookie);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "account_already_exists" });
    expect(stub.session).not.toHaveBeenCalled();
    expect(stub.token).not.toHaveBeenCalled();
  });
  it("requires same origin and the custom header for both endpoints", async () => {
    for (const path of ["challenge", "credential"]) {
      expect((await post(path, { intent: "login" }, "", { Origin: "https://other.invalid" })).status).toBe(403);
      expect((await post(path, { intent: "login" }, "", { "X-HRB-Google": "" })).status).toBe(403);
    }
    expectNoSession();
  });
  it("rejects a switched intent, missing cookie and another browser's challenge", async () => {
    const { nonce, cookie } = await challenge();
    const credential = await sign(nonce);
    const other = await challenge();
    expect(other.nonce).not.toEqual(nonce);
    expect((await post("credential", { intent: "signup", credential, businessName: "Test" }, cookie)).status).toBe(401);
    for (const value of ["", other.cookie]) {
      expect((await post("credential", { intent: "login", credential }, value)).status).toBe(401);
    }
    expectNoSession();
  });
  it.each([
    { nonce: "other" }, { iss: "https://other.invalid" }, { aud: "other" }, { azp: "other" },
    { exp: 1 }, { sub: "" }, { email_verified: false },
  ])("rejects invalid claims %j before touching accounts", async patch => {
    const { nonce, cookie, intent } = await challenge();
    const res = await post("credential", { intent, credential: await sign(nonce, patch) }, cookie);
    expect(res.status).toBe(401);
    expectNoSession();
  });
  it("rejects an unknown signing key even when the key identifier matches", async () => {
    const { nonce, cookie, intent } = await challenge();
    const credential = await sign(nonce, {}, (await generateKeyPair("RS256")).privateKey);
    expect((await post("credential", { intent, credential }, cookie)).status).toBe(401);
    expectNoSession();
  });
  it("rejects a previously consumed challenge even when the original cookie is presented", async () => {
    const dialect = new PgDialect();
    stub.execute.mockImplementation(async query => ({
      rows: /FROM\s+"?otp_codes/i.test(dialect.sqlToQuery(query).sql) ? [{ id: 1 }] : [],
    }));
    const { nonce, cookie, intent } = await challenge();
    expect((await post("credential", { intent, credential: await sign(nonce) }, cookie)).status).toBe(401);
    expectNoSession();
  });
});
