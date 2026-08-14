import { describe, expect, it, vi, beforeEach } from "vitest";
import crypto from "crypto";

// Mock the database for unit tests
vi.mock("../db", () => ({
  getDb: vi.fn(() => null),
}));

describe("Auth Module - Unit Tests", () => {
  describe("OTP Code Generation", () => {
    it("generates a 6-digit numeric code", () => {
      const code = crypto.randomInt(100000, 999999).toString();
      expect(code).toMatch(/^\d{6}$/);
      expect(parseInt(code)).toBeGreaterThanOrEqual(100000);
      expect(parseInt(code)).toBeLessThanOrEqual(999999);
    });

    it("hashes code with SHA-256", () => {
      const code = "123456";
      const hash = crypto.createHash("sha256").update(code).digest("hex");
      expect(hash).toHaveLength(64);
      // Same input produces same hash
      const hash2 = crypto.createHash("sha256").update(code).digest("hex");
      expect(hash).toBe(hash2);
      // Different input produces different hash
      const hash3 = crypto.createHash("sha256").update("654321").digest("hex");
      expect(hash).not.toBe(hash3);
    });
  });

  describe("Session Token Generation", () => {
    it("generates a 128-character hex refresh token", () => {
      const token = crypto.randomBytes(64).toString("hex");
      expect(token).toHaveLength(128);
      expect(token).toMatch(/^[0-9a-f]+$/);
    });

    it("generates unique tokens each time", () => {
      const t1 = crypto.randomBytes(64).toString("hex");
      const t2 = crypto.randomBytes(64).toString("hex");
      expect(t1).not.toBe(t2);
    });
  });

  describe("JWT Access Token", () => {
    // Every access token is bound to a server-side session id. A token that is not
    // bound to a session CANNOT BE REVOKED: if it leaks it stays valid until it
    // expires, even after the user is removed and the password changed. The binding
    // is what makes "log out" and "revoke access" real actions rather than gestures.
    // These tests previously called createAccessToken with three arguments;
    // restoring that signature to make them pass would restore an unrevocable
    // token, so the tests were updated instead of the code.
    const TEST_SESSION_ID = 4242;

    // HS256 signs with a symmetric key, so the secret's length is the ceiling on
    // the signature's strength. Whoever recovers a guessable secret can mint a
    // token bearing any role — becoming the owner without breaking anything else.
    // The 32-character (256-bit) floor matches the algorithm. These tests used 26-
    // and 8-character secrets, i.e. they certified authentication against a
    // configuration production is right to refuse.
    const TEST_SECRET = "vitest-access-token-secret-000000000001";
    const TEST_SECRET_A = "vitest-access-token-secret-A-00000000AA";
    const TEST_SECRET_B = "vitest-access-token-secret-B-00000000BB";

    // This test previously asserted that a correctly signed token verifies. It no
    // longer does, and that is the point: verifyAccessToken does not accept a
    // signature on its own. After checking the signature it also requires
    //
    //   - a session row that exists, is not revoked and has not expired,
    //   - users.status === "active",
    //   - users.role === the role inside the token,
    //   - users.tenantId === the tenant inside the token,
    //   - a reachable database (no db -> null).
    //
    // The middle two matter operationally. Demote a manager to operator and their
    // existing token still says role:"admin" — it is refused because the stored
    // role no longer matches, so the demotion takes effect immediately rather than
    // whenever the token happens to expire. The same holds for moving a user
    // between organisations, which stops a token that is still technically valid
    // from reaching the wrong tenant's data.
    //
    // This file mocks the database to null, so refusal is the correct outcome here.
    // Asserting acceptance would require pretending the session store answered.
    it("issues a well-formed token and refuses it without a verifiable session", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");

      process.env.JWT_SECRET = TEST_SECRET;

      const token = await createAccessToken(1, "admin", "default", TEST_SESSION_ID);
      expect(token).toBeTruthy();
      expect(token.split(".")).toHaveLength(3);

      // The claims are present and correct inside the token itself.
      const claims = JSON.parse(
        Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
      );
      expect(claims.userId).toBe(1);
      expect(claims.role).toBe("admin");
      expect(claims.tenantId).toBe("default");
      expect(claims.sid).toBe(TEST_SESSION_ID);
      expect(claims.jti).toBeTruthy();

      // And yet it is refused, because the session cannot be confirmed. Fail
      // closed: an unverifiable token is not a valid one.
      await expect(verifyAccessToken(token)).resolves.toBeNull();
    });

    it("rejects tampered tokens", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");
      process.env.JWT_SECRET = TEST_SECRET;
      
      const token = await createAccessToken(1, "admin", "default", TEST_SESSION_ID);
      const tampered = token.slice(0, -5) + "XXXXX";
      
      const result = await verifyAccessToken(tampered);
      expect(result).toBeNull();
    });

    it("refuses a JWT secret shorter than 32 characters", async () => {
      const { createAccessToken } = await import("./sessions");
      const original = process.env.JWT_SECRET;
      try {
        process.env.JWT_SECRET = "short-secret";
        await expect(
          createAccessToken(1, "admin", "default", TEST_SESSION_ID),
        ).rejects.toThrow(/32 characters/);
      } finally {
        process.env.JWT_SECRET = original;
      }
    });

    it("refuses to mint a token without a valid session id", async () => {
      const { createAccessToken } = await import("./sessions");
      process.env.JWT_SECRET = TEST_SECRET;
      // 0, negatives and non-integers are all rejected: each would produce a
      // token whose `sid` cannot be matched to a revocable session row.
      await expect(createAccessToken(1, "admin", "default", 0)).rejects.toThrow();
      await expect(createAccessToken(1, "admin", "default", -1)).rejects.toThrow();
      await expect(createAccessToken(1, "admin", "default", 1.5)).rejects.toThrow();
    });

    it("rejects tokens signed with different secret", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");
      
      process.env.JWT_SECRET = TEST_SECRET_A;
      const token = await createAccessToken(1, "admin", "default", TEST_SESSION_ID);
      
      process.env.JWT_SECRET = TEST_SECRET_B;
      const result = await verifyAccessToken(token);
      expect(result).toBeNull();
    });
  });

  describe("Refresh Token Reuse Detection", () => {
    it("rejects reuse of a revoked token (returns null)", async () => {
      // This is a unit-level test for the logic: if session.revoked is true,
      // refreshSession should return null and revoke all user sessions
      const { refreshSession } = await import("./sessions");
      // With no DB, refreshSession returns null (safe fallback)
      const result = await refreshSession("fake-revoked-token-12345");
      expect(result).toBeNull();
    });
  });

  describe("RBAC Middleware Functions", () => {
    it("requireModule returns 401 without auth header", async () => {
      const { requireModule } = await import("./rbac");
      const middleware = requireModule("admin");

      // Typed doubles rather than `as any`. A cast here would let the middleware
      // signature change underneath this test while it kept passing, and this is
      // one of the two files that constitute the evidence base for the auth gate.
      const req = { headers: {} as Record<string, string | undefined> };
      const res = {
        status: (code: number) => ({
          json: (body: unknown) => ({ statusCode: code, body }),
        }),
      };
      const next = vi.fn();

      const result = await middleware(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(result).toMatchObject({ statusCode: 401 });
    });

    it("requireRole returns 401 without auth header", async () => {
      const { requireRole } = await import("./rbac");
      const middleware = requireRole("admin");

      // Typed doubles rather than `as any`. A cast here would let the middleware
      // signature change underneath this test while it kept passing, and this is
      // one of the two files that constitute the evidence base for the auth gate.
      const req = { headers: {} as Record<string, string | undefined> };
      const res = {
        status: (code: number) => ({
          json: (body: unknown) => ({ statusCode: code, body }),
        }),
      };
      const next = vi.fn();

      const result = await middleware(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(result).toMatchObject({ statusCode: 401 });
    });
  });

  describe("RBAC Permission Check", () => {
    // The wildcard is expanded, never honoured as a wildcard.
    //
    // This test previously asserted hasPermission(["*"], "anything") === true —
    // that ANY string, including a module that does not exist, was granted. That
    // is silent privilege creep: a module added tomorrow (insurance, groceries)
    // would be granted retroactively to everyone holding "*", with no decision
    // taken by the owner.
    //
    // normalizePermissions now expands "*" to the modules known TODAY and drops
    // the wildcard from the result, so hasPermission never sees it. A future
    // module requires an explicit grant.
    it("expands the wildcard to known modules and never honours it directly", async () => {
      const { hasPermission, normalizePermissions, RBAC_MODULES } = await import("./rbac");

      // Raw "*" grants nothing: it is not a module.
      expect(hasPermission(["*"], "dashboard")).toBe(false);
      expect(hasPermission(["*"], "anything")).toBe(false);

      // Expanded, it grants every module that exists now.
      const expanded = normalizePermissions(["*"]);
      expect(expanded).not.toContain("*");
      expect(expanded).toEqual([...RBAC_MODULES]);
      expect(hasPermission(expanded, "dashboard")).toBe(true);
      expect(hasPermission(expanded, "admin")).toBe(true);

      // A name that is not a registered module is refused even after expansion.
      expect(hasPermission(expanded, "anything")).toBe(false);
      expect(hasPermission(expanded, "future-unreviewed-module")).toBe(false);
    });

    it("operations_manager has defined modules only", async () => {
      const { hasPermission } = await import("./rbac");
      const ops = ["dashboard", "fleet", "tracking", "inventory", "monitoring", "analytics", "alerts", "integrations", "warehouse", "notifications", "reports", "settings"];
      
      expect(hasPermission(ops, "dashboard")).toBe(true);
      expect(hasPermission(ops, "fleet")).toBe(true);
      expect(hasPermission(ops, "admin")).toBe(false);
      expect(hasPermission(ops, "hr")).toBe(false);
      expect(hasPermission(ops, "accounting")).toBe(false);
    });

    it("readonly_manager has 5 screens only", async () => {
      const { hasPermission } = await import("./rbac");
      const readonly = ["dashboard", "fleet", "tracking", "inventory", "monitoring"];
      
      expect(hasPermission(readonly, "dashboard")).toBe(true);
      expect(hasPermission(readonly, "monitoring")).toBe(true);
      expect(hasPermission(readonly, "analytics")).toBe(false);
      expect(hasPermission(readonly, "admin")).toBe(false);
      expect(hasPermission(readonly, "settings")).toBe(false);
      expect(hasPermission(readonly, "warehouse")).toBe(false);
    });

    it("route-to-module mapping works correctly", async () => {
      const { getModuleForRoute } = await import("./rbac");
      expect(getModuleForRoute("/dashboard")).toBe("dashboard");
      expect(getModuleForRoute("/fleet/vehicles")).toBe("fleet");
      expect(getModuleForRoute("/admin/users")).toBe("admin");
      expect(getModuleForRoute("/monitoring/sensors")).toBe("monitoring");
      expect(getModuleForRoute("/accounting/invoices")).toBe("accounting");
      expect(getModuleForRoute("/hr/employees")).toBe("hr");
    });
  });
});
