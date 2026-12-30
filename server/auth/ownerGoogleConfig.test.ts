import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerOwnerAiGateway } from "./ownerAiGateway";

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
