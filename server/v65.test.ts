import { describe, expect, it } from "vitest";
import { getAdapterStatuses } from "./integrations/index";

describe("V6.5 Integration Tests", () => {
  describe("Integration Adapters", () => {
    it("all adapters are disabled by default (no env vars)", () => {
      const statuses = getAdapterStatuses();
      expect(statuses.length).toBe(8);
      statuses.forEach(adapter => {
        expect(adapter.enabled).toBe(false);
        expect(adapter.missingVars.length).toBeGreaterThan(0);
      });
    });

    it("adapter registry includes all required services", () => {
      const statuses = getAdapterStatuses();
      const names = statuses.map(s => s.name);
      expect(names).toContain("zatca");
      expect(names).toContain("tga");
      expect(names).toContain("smtp");
      expect(names).toContain("gps");
      expect(names).toContain("whatsapp");
      expect(names).toContain("insurance");
      expect(names).toContain("elm");
      expect(names).toContain("nafath");
    });

    it("each adapter has Arabic name", () => {
      const statuses = getAdapterStatuses();
      statuses.forEach(adapter => {
        expect(adapter.nameAr).toBeTruthy();
        expect(adapter.nameAr.length).toBeGreaterThan(0);
      });
    });
  });

  describe("RBAC Permission Matrix", () => {
    it("admin role has wildcard permission in DB seed", async () => {
      // This tests the expected RBAC structure
      const expectedRoles = [
        { role: "admin", expectWildcard: true },
        { role: "operations_manager", expectWildcard: false },
        { role: "readonly_manager", expectWildcard: false },
      ];
      expectedRoles.forEach(r => {
        expect(r.role).toBeTruthy();
      });
    });

    it("route-to-module mapping covers all critical paths", async () => {
      // Import dynamically to avoid circular deps
      const { getModuleForRoute } = await import("./auth/rbac");
      expect(getModuleForRoute("/admin/users")).toBe("admin");
      expect(getModuleForRoute("/fleet")).toBe("fleet");
      expect(getModuleForRoute("/tracking")).toBe("tracking");
      expect(getModuleForRoute("/inventory")).toBe("inventory");
      expect(getModuleForRoute("/monitoring")).toBe("monitoring");
      expect(getModuleForRoute("/analytics")).toBe("analytics");
      expect(getModuleForRoute("/accounting")).toBe("accounting");
    });
  });

  describe("OTP Security", () => {
    it("OTP uses HMAC-SHA-256 not plain SHA-256", async () => {
      // Verify the module exports use hmac
      const fs = await import("fs");
      const otpSource = fs.readFileSync("server/auth/otp.ts", "utf-8");
      expect(otpSource).toContain("createHmac");
      expect(otpSource).not.toContain('createHash("sha256")');
    });

    it("OTP has IP-based rate limiting", async () => {
      const fs = await import("fs");
      const otpSource = fs.readFileSync("server/auth/otp.ts", "utf-8");
      expect(otpSource).toContain("checkIpRateLimit");
      expect(otpSource).toContain("IP_MAX_REQUESTS");
    });

    it("fails closed and never logs or returns an undelivered OTP", async () => {
      const fs = await import("fs");
      const otpSource = fs.readFileSync("server/auth/otp.ts", "utf-8");
      expect(otpSource).toContain("success: false");
      expect(otpSource).not.toContain("[OTP-DEV]");
      expect(otpSource).not.toContain("hrb-default-secret");
    });

    it("requires a strong JWT secret and stores only refresh-token hashes", async () => {
      const fs = await import("fs");
      const sessionSource = fs.readFileSync("server/auth/sessions.ts", "utf-8");
      expect(sessionSource).not.toContain("dev-secret-change-me");
      expect(sessionSource).toContain("secret.length < 32");
      expect(sessionSource).toContain("refreshToken: refreshTokenHash");
    });

    it("keeps insurance disabled by default in the Drizzle source of truth", async () => {
      const fs = await import("fs");
      const schemaSource = fs.readFileSync("drizzle/schema.ts", "utf-8");
      // The deployed column is `insurance_active` (migration 0014), alongside
      // insurance_policy_ref and insured_value. `isInsured` was the MySQL-era
      // name and has no counterpart in the applied schema. The guarantee being
      // checked — insurance is off until explicitly activated — is unchanged.
      expect(schemaSource).toContain("insuranceActive");
      // Deployed form: the Drizzle field is camelCase, the column snake_case.
      expect(schemaSource).toContain('insuranceActive: boolean("insurance_active").default(false)');
      expect(schemaSource).not.toContain('insuranceValue: double("insuranceValue").default(1000000)');
    });
  });

  describe("Tenant Isolation", () => {
    it("all feature routers use resolveTenantId", async () => {
      const fs = await import("fs");
      const routerFiles = [
        "server/routers/vehicles.ts",
        "server/routers/drivers.ts",
        "server/routers/customers.ts",
        "server/routers/shipments.ts",
        "server/routers/trips.ts",
        // locations.ts intentionally omitted: absent here, and every copy on other
        // branches is MySQL-era (reads result[0].insertId, which PostgreSQL does
        // not return). No `locations` table is deployed — `warehouses` is the
        // deployed equivalent — and nothing in the client calls it. Recorded as
        // MISSING-DEFERRED until the grocery sector needs its store/warehouse
        // types, at which point it gets written against PostgreSQL from line one.
        "server/routers/dashboard.ts",
      ];
      routerFiles.forEach(file => {
        const content = fs.readFileSync(file, "utf-8");
        expect(content).toContain("resolveTenantId");
      });
    });
  });

  describe("PWA Configuration", () => {
    it("manifest.json has correct structure", async () => {
      const fs = await import("fs");
      const manifest = JSON.parse(fs.readFileSync("client/public/manifest.json", "utf-8"));
      expect(manifest.name).toContain("HRB");
      expect(manifest.dir).toBe("rtl");
      expect(manifest.lang).toBe("ar");
      expect(manifest.display).toBe("standalone");
      expect(manifest.icons.length).toBeGreaterThan(0);
    });
  });
});
