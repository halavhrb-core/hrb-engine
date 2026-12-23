import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSubscriptionSignupRoutes } from "../_core/subscriptionSignupRoutes";
import { authRouter } from "./router";

const stub = vi.hoisted(() => ({
  actor: vi.fn(), db: vi.fn(), send: vi.fn(), audit: vi.fn(), request: vi.fn(),
}));
vi.mock("../db", () => ({ getDb: stub.db }));
vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest: stub.actor } }));
vi.mock("./sessions", () => ({}));
vi.mock("./rbac", () => ({}));
vi.mock("./phoneLogin", () => ({}));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: stub.audit }));
vi.mock("./otp", () => ({ requestOtp: stub.request, verifyOtp: vi.fn() }));

const owner = { id: 71, email: "owner@example.invalid", role: "admin", status: "active",
  oauthProvider: "google", tenantId: "platform" };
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
  vi.stubGlobal("fetch", stub.send);
  stub.actor.mockResolvedValue(owner);
  stub.audit.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("Madar mail and tenant boundaries", () => {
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
  it("only accepts the same-origin fixed recipient, one message, with an audit receipt", async () => {
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    stub.send.mockResolvedValue(Response.json({ id: "provider-id" }));
    const r = await call("owner/mail");
    expect(await r.json()).toEqual({ provider: "resend", trialOnly: true, configured: false, canTest: true });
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
