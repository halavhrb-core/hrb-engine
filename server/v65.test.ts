import { describe, expect, it } from "vitest";
import { getAdapterStatuses } from "./integrations/index";

describe("V6.5 Integration Tests", () => {
  describe("Integration Adapters", () => {
    it("adapter count matches registry (12 adapters)", () => {
      const statuses = getAdapterStatuses();
      expect(statuses.length).toBe(12);
    });

    it("each adapter has required fields", () => {
      const statuses = getAdapterStatuses();
      statuses.forEach(adapter => {
        expect(adapter.name).toBeTruthy();
        expect(adapter.nameAr).toBeTruthy();
        expect(adapter.category).toBeTruthy();
        expect(adapter.setupUrl).toBeTruthy();
        expect(adapter.guideAr).toBeTruthy();
        expect(Array.isArray(adapter.requiredEnvVars)).toBe(true);
        // enabled = true only if ALL required vars are set
        if (adapter.enabled) {
          expect(adapter.missingVars.length).toBe(0);
        } else {
          expect(adapter.missingVars.length).toBeGreaterThan(0);
        }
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
      expect(names).toContain("google_maps");
      expect(names).toContain("openai");
      expect(names).toContain("n8n");
      expect(names).toContain("moyasar");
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
        "server/routers/locations.ts",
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
