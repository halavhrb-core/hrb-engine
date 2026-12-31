import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { geminiRejection, registerOwnerAiGateway } from "./ownerAiGateway";

// Test the real businessOwner and identityClientId checks with synthetic inputs.
const fixture = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  googleOAuth: { identityClientId: "", loginOrigin: "" },
}));
vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest: fixture.authenticateRequest } }));
vi.mock("./oauth-adapters", () => ({ googleOAuth: fixture.googleOAuth }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("../_core/trialAcceptance", () => ({}));
vi.mock("../_core/subscriberProvisioning", () => ({}));
vi.mock("../db", () => ({}));

const owner = { id: 21, status: "active", tenantId: "platform", role: "admin", isCron: false };
const validId = "12345-unit.apps.googleusercontent.com";
let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  const router = express.Router();
  registerOwnerAiGateway(router);
  app.use("/api/auth", router);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/auth/owner/google/config";
});
afterAll(() => { server.close(); });
beforeEach(() => {
  vi.stubEnv("HRB_APP_SCOPE", "business");
  vi.stubEnv("HRB_GOOGLE_IDENTITY_ENABLED", "true");
  vi.stubEnv("JWT_SECRET", "x".repeat(48));
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(owner.id));
  fixture.googleOAuth.identityClientId = validId;
  fixture.googleOAuth.loginOrigin = "https://hrb.it.com";
  fixture.authenticateRequest.mockReset().mockResolvedValue(owner);
});
afterEach(() => { vi.unstubAllEnvs(); });

async function read(status: number) {
  const response = await fetch(url, { redirect: "error" });
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.has("set-cookie")).toBe(false);
  return response.json();
}

describe("Madar owner Google connection configuration", () => {
  it("returns only the public ID, without a login challenge or provider request", async () => {
    expect(await read(200)).toEqual({ configured: true, clientId: validId });
  });
  it("rejects an expired session and non-business deployments", async () => {
    fixture.authenticateRequest.mockRejectedValueOnce(new Error("expired"));
    expect(await read(403)).toEqual({ error: "OWNER_ONLY" });
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect(await read(403)).toEqual({ error: "OWNER_ONLY" });
  });
  it.each([{ id: 22 }, { status: "disabled" }, { role: "user" }, { tenantId: "other" }, { isCron: true }])(
    "denies an ineligible principal %o", async change => {
      fixture.authenticateRequest.mockResolvedValueOnce({ ...owner, ...change });
      expect(await read(403)).toEqual({ error: "OWNER_ONLY" });
    },
  );
  it.each(["", "invalid", validId + ".invalid"])("withholds a missing or invalid ID %s", async id => {
    fixture.googleOAuth.identityClientId = id;
    expect(await read(200)).toEqual({ configured: false, clientId: null });
  });
  it("withholds the ID when disabled or for a different origin", async () => {
    vi.stubEnv("HRB_GOOGLE_IDENTITY_ENABLED", "false");
    expect(await read(200)).toEqual({ configured: false, clientId: null });
    vi.stubEnv("HRB_GOOGLE_IDENTITY_ENABLED", "true");
    fixture.googleOAuth.loginOrigin = "https://example.invalid";
    expect(await read(200)).toEqual({ configured: false, clientId: null });
  });
});

describe("Madar setup does not disclose keys or infer consent", () => {
  const setup = () => fetch(url.replace("/config", "/setup"), { redirect: "error" });
  it("requires the owner and returns a single setup step only for the correct client", async () => {
    vi.stubEnv("HRB_OWNER_GOOGLE_CLIENT_SECRET", "");
    vi.stubEnv("HRB_ELIAS_GOOGLE_CLIENT_SECRET", "");
    expect(await (await setup()).json()).toEqual({ step: "review" });
    fixture.googleOAuth.identityClientId = "933480943206-jpip-test.apps.googleusercontent.com";
    const result = await setup();
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await result.json()).toEqual({ step: "configure_madar" });
    vi.stubEnv("HRB_OWNER_GOOGLE_CLIENT_SECRET", "fixture-credential");
    expect(await (await setup()).json()).toEqual({ step: "review" });
    fixture.authenticateRequest.mockResolvedValueOnce({ ...owner, id: 22 });
    expect((await setup()).status).toBe(403);
    vi.stubEnv("HRB_APP_SCOPE", "office");
    expect((await setup()).status).toBe(403);
  });

  it.each([
    ["SERVICE_DISABLED", "SERVICE_DISABLED"],
    ["API_KEY_INVALID", "KEY_REJECTED"],
    ["API_KEY_SERVICE_BLOCKED", "KEY_SCOPE"],
    ["API_KEY_HTTP_REFERRER_BLOCKED", "KEY_SOURCE"],
    ["API_KEY_IP_ADDRESS_BLOCKED", "KEY_SOURCE"],
    ["BILLING_DISABLED", "PROJECT_BILLING"],
    ["CONSUMER_SUSPENDED", "PROJECT_RESTRICTED"],
    ["FREE_TIER_VERIFICATION_REQUIRED", "PROJECT_VERIFICATION"],
    ["fixture-credential", "ACCESS_DENIED"],
  ])("returns only allowed failure codes for %s", (reason, code) => {
    const info = { "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason, metadata: { key: "fixture-credential" } };
    expect(geminiRejection(403, { error: { details: [info], message: "fixture-credential" } })).toBe(code);
  });

  it("distinguishes 401 and 403 without inferring billing or exposing raw payloads", () => {
    expect(geminiRejection(403, null)).toBe("ACCESS_DENIED");
    expect(geminiRejection(401, {})).toBe("AUTH_FAILED");
    expect(geminiRejection(403, { error: { message: "Your API key was reported as leaked; fixture" } })).toBe("KEY_REPORTED");
    expect(geminiRejection(400, { error: { message: "User location is not supported" } })).toBe("LOCATION_UNAVAILABLE");
    expect(geminiRejection(429, {})).toBe("RATE_LIMITED");
    expect(geminiRejection(404, {})).toBe("MODEL_UNAVAILABLE");
    expect(geminiRejection(502, { error: { message: "something else" } })).toBe("UNAVAILABLE");
  });
});
