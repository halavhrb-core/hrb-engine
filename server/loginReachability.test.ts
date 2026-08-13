import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

/**
 * Regression guard for a blocking defect found on the live deployment.
 *
 * The sign-in screen calls `msOAuth.getLoginUrl` to learn whether Microsoft
 * login is available. That procedure sat behind the authenticated policy, so an
 * unauthenticated visitor — precisely the only person who needs it — received
 * UNAUTHORIZED. The page therefore reported failure permanently, and no user
 * could ever start a sign-in.
 *
 * These tests assert the readiness probe is reachable anonymously, that it
 * leaks nothing, and that opening it did not weaken any other route.
 */

function anonymousContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {}, ip: "127.0.0.1" } as TrpcContext["req"],
    res: { clearCookie: () => {}, cookie: () => {} } as unknown as TrpcContext["res"],
  };
}

describe("login readiness reachability", () => {
  it("answers an anonymous caller instead of rejecting the request", async () => {
    const caller = appRouter.createCaller(anonymousContext());
    const result = await caller.msOAuth.getLoginUrl();
    expect(result).toHaveProperty("enabled");
    expect(result).toHaveProperty("reason");
  });

  it("classifies the current environment rather than returning an opaque failure", async () => {
    const caller = appRouter.createCaller(anonymousContext());
    const result = await caller.msOAuth.getLoginUrl();
    expect([
      "ready",
      "provider_disabled",
      "configuration_incomplete",
      "provider_store_unavailable",
    ]).toContain(result.reason);
  });

  it("returns no credential material to an anonymous caller", async () => {
    const caller = appRouter.createCaller(anonymousContext());
    const result = await caller.msOAuth.getLoginUrl();
    const serialized = JSON.stringify(result);
    for (const forbidden of ["client_id", "clientId", "tenant_azure_id", "secret", "client_secret"]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("still refuses anonymous access to the administrative provider status", async () => {
    const caller = appRouter.createCaller(anonymousContext());
    await expect(caller.msOAuth.status()).rejects.toThrow();
  });

  it("still refuses anonymous access to business data routes", async () => {
    const caller = appRouter.createCaller(anonymousContext());
    await expect(caller.dashboard.stats()).rejects.toThrow();
  });
});
