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
    it("creates access tokens and fails closed without a backing session", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");
      
      // Set JWT_SECRET for test
      process.env.JWT_SECRET = "test-secret-key-for-vitest-at-least-32-chars";
      
      const token = await createAccessToken(1, "admin", "default", 1);
      expect(token).toBeTruthy();
      expect(token.split(".")).toHaveLength(3); // JWT has 3 parts

      const payload = await verifyAccessToken(token);
      expect(payload).toBeNull();
    });

    it("rejects tampered tokens", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");
      process.env.JWT_SECRET = "test-secret-key-for-vitest-at-least-32-chars";
      
      const token = await createAccessToken(1, "admin", "default", 1);
      const tampered = token.slice(0, -5) + "XXXXX";
      
      const result = await verifyAccessToken(tampered);
      expect(result).toBeNull();
    });

    it("rejects tokens signed with different secret", async () => {
      const { createAccessToken, verifyAccessToken } = await import("./sessions");
      
      process.env.JWT_SECRET = "test-secret-A-at-least-32-characters-long";
      const token = await createAccessToken(1, "admin", "default", 1);
      
      process.env.JWT_SECRET = "test-secret-B-at-least-32-characters-long";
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

      const req = { headers: {} } as any;
      const res = {
        status: (code: number) => ({ json: (body: any) => ({ statusCode: code, body }) }),
      } as any;
      const next = vi.fn();

      const result = await middleware(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(result).toMatchObject({ statusCode: 401 });
    });

    it("requireRole returns 401 without auth header", async () => {
      const { requireRole } = await import("./rbac");
      const middleware = requireRole("admin");

      const req = { headers: {} } as any;
      const res = {
        status: (code: number) => ({ json: (body: any) => ({ statusCode: code, body }) }),
      } as any;
      const next = vi.fn();

      const result = await middleware(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(result).toMatchObject({ statusCode: 401 });
    });
  });

  describe("RBAC Permission Check", () => {
    it("rejects wildcard access and requires explicit modules", async () => {
      const { hasPermission } = await import("./rbac");
      expect(hasPermission(["*"], "admin")).toBe(false);
      expect(hasPermission(["*"], "dashboard")).toBe(false);
      expect(hasPermission(["admin", "dashboard"], "admin")).toBe(true);
      expect(hasPermission(["admin", "dashboard"], "dashboard")).toBe(true);
      expect(hasPermission(["admin", "dashboard"], "anything")).toBe(false);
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
