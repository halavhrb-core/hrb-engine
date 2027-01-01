import { INDIVIDUAL_TERMS_VERSION } from "@shared/individualAccount";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSubscriptionSignupRoutes } from "../_core/subscriptionSignupRoutes";
import { authRouter } from "./router";

const stub = vi.hoisted(() => ({
  actor: vi.fn(), db: vi.fn(), send: vi.fn(), audit: vi.fn(), request: vi.fn(), verify: vi.fn(), provision: vi.fn(),
}));
vi.mock("../db", () => ({ getDb: stub.db }));
vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest: stub.actor, createSessionToken: async () => "unit" } }));
vi.mock("./sessions", () => ({}));
vi.mock("./rbac", () => ({}));
vi.mock("./phoneLogin", () => ({ phoneReady: async () => false }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: stub.audit }));
vi.mock("./otp", () => ({ requestOtp: stub.request, verifyOtp: stub.verify }));
vi.mock("../_core/subscriberProvisioning", async importOriginal => ({
  ...await importOriginal<typeof import("../_core/subscriberProvisioning")>(),
  provisionVerifiedSubscriber: stub.provision,
}));

const owner = { id: 71, email: "owner@example.invalid", role: "admin", status: "active",
  oauthProvider: "google", tenantId: "platform" };
const whatsappTestSettings = {
  WHATSAPP_MODE: "test",
  WHATSAPP_API_TOKEN: "synthetic-token",
  WHATSAPP_PHONE_ID: "1234567",
  WHATSAPP_GRAPH_VERSION: "v25.0",
  WHATSAPP_VERIFY_TOKEN: "synthetic-verify",
  WHATSAPP_APP_SECRET: "synthetic-secret",
  WHATSAPP_OTP_TEMPLATE: "example_otp",
  WHATSAPP_TEST_RECIPIENTS: "12345678901",
};
const whatsappOff = {
  enabled: false, testMode: false, sender: false, webhook: false, template: false, recipients: false,
};
const http = globalThis.fetch;
let server: Server;
let base: string;
const call = (path: string, body?: object, origin = "https://hrb.it.com") =>
  http(base + path, { method: body ? "POST" : "GET",
    headers: { origin, "content-type": "application/json" },
    body: body && JSON.stringify(body) });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerSubscriptionSignupRoutes(app);
  app.use("/api/auth", authRouter);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/auth/";
});
afterAll(() => { server?.close(); });
beforeEach(() => {
  vi.stubEnv("HRB_APP_SCOPE", "business");
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(owner.id));
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("RESEND_FROM", "onboarding@resend.dev");
  for (const key of Object.keys(whatsappTestSettings)) vi.stubEnv(key, "");
  vi.stubGlobal("fetch", stub.send);
  stub.actor.mockResolvedValue(owner);
  stub.audit.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("Madar mail and tenant boundaries", () => {
  it("requires email verification for individuals and never trusts a submitted role or workspace", async () => {
    const body = { accountType: "individual", profession: "engineer", ownerName: "هند", email: "new@example.invalid",
      role: "admin", tenantId: "platform", termsAccepted: true, termsVersion: INDIVIDUAL_TERMS_VERSION };
    expect((await call("subscription/start", body)).status).toBe(503);
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    vi.stubEnv("RESEND_FROM", "verified@example.invalid");
    stub.request.mockResolvedValueOnce({ success: true });
    expect((await call("subscription/start", body)).status).toBe(202);
    stub.verify.mockResolvedValueOnce({ valid: false }).mockResolvedValueOnce({ valid: true });
    expect((await call("subscription/verify", { ...body, code: "123455" })).status).toBe(401);
    expect(stub.provision).not.toHaveBeenCalled();
    stub.provision.mockResolvedValueOnce({ name: body.ownerName, openId: "new", redirectTo: "/subscriber" });
    expect((await call("subscription/verify", { ...body, code: "123456" })).status).toBe(201);
    expect(stub.provision).toHaveBeenCalledExactlyOnceWith({
      email: body.email, ownerName: body.ownerName, businessName: "مساحة شخصية · مهندس", provider: "email_otp",
      trialAcceptance: { accepted: true, acceptedAt: expect.any(String), version: INDIVIDUAL_TERMS_VERSION,
        accountType: "individual", profession: body.profession },
    });
  });
  it.each(["request-otp", "forgot-password", "subscription/start"])(
    "reports an unavailable sender before looking up any account on %s", async path => {
      const r = await call(path, { email: owner.email, termsAccepted: true, termsVersion: TRIAL_TERMS_VERSION });
      expect(r.status).toBe(503);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toMatchObject({ error: "EMAIL_OTP_UNAVAILABLE" });
      expect(stub.db).not.toHaveBeenCalled();
      expect(stub.request).not.toHaveBeenCalled();
    });
  it.each(["request-otp", "forgot-password"])("does not issue %s codes for an owner", async path => {
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    vi.stubEnv("RESEND_FROM", "madar@example.invalid");
    const limit = vi.fn().mockResolvedValueOnce([owner]).mockResolvedValueOnce([]);
    stub.db.mockResolvedValue({ select: () => ({ from: () => ({ where: () => ({ limit }) }) }) });
    const a = await call(path, { email: owner.email });
    const b = await call(path, { email: "absent@example.invalid" });
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(await a.json()).toEqual(await b.json());
    expect(stub.request).not.toHaveBeenCalled();
  });
  it("never returns company information to guests or a platform session", async () => {
    stub.actor.mockRejectedValueOnce(Error("guest"));
    for (let i = 0; i < 2; i++)
      expect(await (await call("verify-cr?cr=1234567890")).json()).toEqual({ name: null });
    expect(stub.db).not.toHaveBeenCalled();
  });
  it.each([{ id: 22 }, { tenantId: "company" }, { status: "disabled" }, { isCron: true }, { role: "user" }])(
    "rejects non-owner sessions %j", async override => {
      stub.actor.mockResolvedValue({ ...owner, ...override });
      expect((await call("owner/mail")).status).toBe(403);
      expect((await call("owner/mail/test", {})).status).toBe(403);
      expect(stub.send).not.toHaveBeenCalled();
    });
  it("disables this operation outside Business and for a missing provider", async () => {
    expect((await call("owner/mail/test", {})).status).toBe(503);
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect((await call("owner/mail")).status).toBe(403);
    expect(stub.send).not.toHaveBeenCalled();
  });
  it("shows only local WhatsApp readiness, without enabling sign-in or contacting Meta", async () => {
    for (const [key, value] of Object.entries(whatsappTestSettings)) vi.stubEnv(key, value);
    const response = await call("owner/mail");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      provider: null, trialOnly: false, configured: false, canTest: false,
      whatsapp: { enabled: false, testMode: true, sender: true, webhook: true, template: true, recipients: true },
    });
    vi.stubEnv("WHATSAPP_MODE", "production");
    vi.stubEnv("WHATSAPP_GRAPH_VERSION", "invalid");
    vi.stubEnv("WHATSAPP_APP_SECRET", " ");
    vi.stubEnv("WHATSAPP_OTP_TEMPLATE", "invalid template");
    vi.stubEnv("WHATSAPP_TEST_RECIPIENTS", "123, 456");
    expect((await (await call("owner/mail")).json()).whatsapp).toEqual(whatsappOff);
    expect(stub.send).not.toHaveBeenCalled();
    expect(stub.request).not.toHaveBeenCalled();
  });
  it("only accepts the same-origin fixed recipient, one message, with an audit receipt", async () => {
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    stub.send.mockResolvedValue(Response.json({ id: "provider-id" }));
    const r = await call("owner/mail");
    expect(await r.json()).toEqual({ provider: "resend", trialOnly: true, configured: false, canTest: true, whatsapp: whatsappOff });
    expect((await call("owner/mail/test", {}, "https://other.invalid")).status).toBe(403);
    expect((await call("owner/mail/test", { to: "any@example.invalid" })).status).toBe(400);
    const accepted = await call("owner/mail/test", {});
    expect(accepted.status).toBe(202);
    const receipt = (await accepted.json()).receipt;
    expect(receipt).toBeTruthy();
    expect(stub.audit).toHaveBeenCalledWith(expect.objectContaining({ correlationId: receipt }));
    expect((await call("owner/mail/test", {})).status).toBe(429);
    expect(stub.send).toHaveBeenCalledTimes(1);
    const message = JSON.parse(stub.send.mock.calls[0][1].body);
    expect(message.to).toEqual([owner.email]);
    expect(message.text).toContain(receipt);
  });
});

describe("Madar platform AI gateway", () => {
  it("rejects unverified sessions, other applications, tenants and cron actors", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    for (const actor of [null, { ...owner, role: "user" }, { ...owner, tenantId: "client" },
      { ...owner, status: "disabled" }, { ...owner, id: 17 }, { ...owner, isCron: true }]) {
      stub.actor.mockResolvedValue(actor);
      expect((await call("owner/ai")).status).toBe(403);
      expect((await call("owner/ai/test", {})).status).toBe(403);
    }
    stub.actor.mockResolvedValue(owner);
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect((await call("owner/ai/test", {})).status).toBe(403);
    expect(stub.send).not.toHaveBeenCalled();
  });

  it("requires a server credential and accepts no prompts or foreign origins", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await (await call("owner/ai")).json()).configured).toBe(false);
    expect((await call("owner/ai/test", {})).status).toBe(503);
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    expect((await call("owner/ai/test", {}, "https://other.invalid")).status).toBe(403);
    expect((await call("owner/ai/test", { prompt: "input" })).status).toBe(400);
    expect((await call("owner/ai/test?url=test", {})).status).toBe(400);
    expect(stub.send).not.toHaveBeenCalled();
  });

  it.each([[401, "AUTH_FAILED"], [403, "ACCESS_DENIED"], [429, "RATE_LIMITED"], [500, "UNAVAILABLE"],
    [404, "MODEL_UNAVAILABLE"], [200, "MODEL_UNAVAILABLE"]] as const)("fails closed on %s", async (status, code) => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    const id = 1000 + status;
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(id));
    stub.actor.mockResolvedValue({ ...owner, id });
    stub.send.mockResolvedValueOnce(Response.json({ name: "untrusted", details: "private" }, { status }));
    const result = await (await call("owner/ai/test", {})).json();
    expect(result).toMatchObject({ verified: false, code, receipt: expect.any(String) });
    expect(stub.audit).toHaveBeenCalledWith(expect.objectContaining({
      auditStatus: "failure", correlationId: result.receipt, metadata: expect.objectContaining({ code }),
    }));
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("reads one fixed model with no data, hides secrets and rate limits the actor", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    const status = await call("owner/ai");
    expect(status.headers.get("cache-control")).toBe("no-store");
    expect(await status.json()).toEqual({ configured: true, model: "gemini-3.1-flash-lite", metadataOnly: true });
    expect(stub.send).not.toHaveBeenCalled();
    stub.send.mockResolvedValueOnce(Response.json({ name: "models/gemini-3.1-flash-lite",
      supportedGenerationMethods: ["generateContent"], extra: "private" }));
    const result = await (await call("owner/ai/test", {})).json();
    expect(result).toMatchObject({ verified: true, code: "VERIFIED", receipt: expect.any(String) });
    expect(JSON.stringify(result)).not.toMatch(/synthetic|private/);
    expect(stub.send).toHaveBeenCalledWith("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite",
      expect.objectContaining({ method: "GET", redirect: "error" }));
    expect(stub.send.mock.calls[0][1].body).toBeUndefined();
    expect(stub.audit).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "platform", correlationId: result.receipt }));
    expect((await call("owner/ai/test", {})).status).toBe(429);
    expect(stub.send).toHaveBeenCalledTimes(1);
  });
});
