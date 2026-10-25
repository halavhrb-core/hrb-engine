import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createOnboardingApp } from "./app";
import { COOKIE_NAME, REFRESH_COOKIE_NAME } from "../../shared/const";
import { ONBOARDING_REFRESH_COOKIE_NAME, ONBOARDING_SESSION_COOKIE_NAME } from "./sessionBoundary";

describe("isolated onboarding HTTP surface (no database substitute)", () => {
  let server: Server;
  let origin: string;
  beforeAll(async () => {
    server = createOnboardingApp("synthetic-source-identity").listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("HTTP_ADDRESS_REQUIRED");
    origin = `http://127.0.0.1:${address.port}`;
  });
  afterAll(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });

  it("identifies the scoped runtime without claiming production acceptance", async () => {
    const response = await fetch(`${origin}/api/version`);
    expect(await response.json()).toMatchObject({
      service: "hrb-phase1-onboarding",
      commit: "synthetic-source-identity",
      sessionScope: "ONBOARDING_PREVIEW_COOKIE_ONLY",
      sessionKeyScope: "DEDICATED_ONBOARDING_SECRET",
      productionAccepted: false,
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it.each(["/api/loyalty", "/api/partner", "/api/integrations", "/api/auth/stats", "/api/auth/verify-cr", "/api/subscription/cancel"])("excludes %s", async path => {
    for (const method of ["GET", "POST"]) {
      const response = await fetch(`${origin}${path}`, { method });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "OUTSIDE_ONBOARDING_SCOPE" });
    }
  });
  it.each(["tenantAdvisor.status", "retailOperationalControls.closure.resolveBootstrap", "employees.list", "businessOnboarding.approveLegalDataAdmission"])("does not mount %s", async procedure => {
    const response = await fetch(`${origin}/api/trpc/${procedure}`);
    expect(response.status).toBe(404);
  });
  it("denies an anonymous setup read through actual HTTP middleware", async () => {
    const response = await fetch(`${origin}/api/trpc/businessOnboarding.journey`);
    expect(response.status).toBe(401);
  });
  it("does not accept bearer, platform cookies or client-supplied tenancy as an onboarding session", async () => {
    const response = await fetch(`${origin}/api/trpc/businessOnboarding.journey`, {
      headers: {
        authorization: "Bearer synthetic-forged-session",
        cookie: `${COOKIE_NAME}=production-session; ${REFRESH_COOKIE_NAME}=production-refresh`,
        "x-tenant-id": "another-tenant",
      },
    });
    expect(response.status).toBe(401);
  });
  it("clears only isolated access and refresh cookie names", async () => {
    const response = await fetch(`${origin}/api/auth/logout`, {
      method: "POST",
      headers: { cookie: `${COOKIE_NAME}=production-session; ${REFRESH_COOKIE_NAME}=production-refresh` },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    const setCookies = response.headers.getSetCookie();
    expect(setCookies.some(cookie => cookie.startsWith(`${ONBOARDING_SESSION_COOKIE_NAME}=`))).toBe(true);
    expect(setCookies.some(cookie => cookie.startsWith(`${ONBOARDING_REFRESH_COOKIE_NAME}=`))).toBe(true);
    expect(setCookies.some(cookie => cookie.startsWith(`${COOKIE_NAME}=`))).toBe(false);
    expect(setCookies.some(cookie => cookie.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(false);
  });
  it("denies cross-origin writes before invoking registration", async () => {
    const response = await fetch(`${origin}/api/auth/subscription/start`, {
      method: "POST", headers: { origin: "https://untrusted.example.invalid", "content-type": "application/json" },
      body: JSON.stringify({ email: "synthetic@example.invalid" }),
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "CROSS_ORIGIN_WRITE_DENIED" });
  });
  it("validates incomplete enrollment without creating an account", async () => {
    const response = await fetch(`${origin}/api/auth/subscription/verify`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "INVALID_SUBSCRIPTION_VERIFICATION" });
  });
  it("limits request body size before registration", async () => {
    const response = await fetch(`${origin}/api/auth/subscription/start`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x".repeat(18000) }),
    });
    expect(response.status).toBe(413);
  });
  it("supports a configured HTTPS origin behind a loopback reverse proxy", async () => {
    const proxied = createOnboardingApp("synthetic-source-identity", "https://preview.example.invalid").listen(0, "127.0.0.1");
    await new Promise<void>(resolve => proxied.once("listening", resolve));
    const address = proxied.address();
    if (!address || typeof address === "string") throw new Error("HTTP_ADDRESS_REQUIRED");
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/subscription/verify`, {
        method: "POST", headers: { origin: "https://preview.example.invalid", "content-type": "application/json" }, body: "{}",
      });
      // Allowed to reach input validation, not accepted as a verified account.
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "INVALID_SUBSCRIPTION_VERIFICATION" });
    } finally { await new Promise<void>(resolve => proxied.close(() => resolve())); }
  });
});
