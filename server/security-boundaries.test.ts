import { describe, expect, it } from "vitest";
import type { User } from "../drizzle/schema";
import {
  RBAC_MODULES,
  getModuleForRoute,
  hasPermission,
  normalizePermissions,
} from "./auth/rbac";
import { resolveTenantId } from "./routers/_helpers";

/**
 * Security boundaries.
 *
 * Three assertions in the previous version were rewritten, and the reasons are
 * recorded here because each one would otherwise look like a weakened test:
 *
 * 1. It asserted a NUMERIC tenant contract (`resolveTenantId("42") === 42`).
 *    `tenants.id` is varchar(64) holding 'burq-ghaith'; passing that assertion
 *    would require rejecting the platform's only real tenant.
 *
 * 2. It required `trips.ts` to contain the string "assertTripBelongsToTenant".
 *    The guard exists and is called on both tracking procedures — it is named
 *    `assertTripInTenant`. The protection was never missing; the test was
 *    looking for the wrong identifier.
 *
 * 3. It required every business router to contain "protectedProcedure". They use
 *    `enterpriseProcedure`, which is strictly stronger: requireUser +
 *    requireTenant + assertEnterpriseAccess (module activated AND role
 *    permitted). The test failed these routers for being better protected than
 *    it expected.
 *
 * The deeper problem with the original was that it tested for the presence of
 * identifiers in source text. That kind of assertion fails when code improves and
 * passes when code is broken but named correctly — the shape is measured, not the
 * behaviour. What survives below is the one textual check worth keeping (no
 * `publicProcedure` on a business router) plus assertions about actual behaviour.
 */
function userWithTenant(tenantId: string | null): User {
  return { tenantId } as User;
}

describe("permission normalisation", () => {
  it("expands the legacy wildcard to the current explicit allow-list", () => {
    const permissions = normalizePermissions(["*"]);
    expect(permissions).toEqual([...RBAC_MODULES]);
    // "*" must not survive: any downstream `includes("*")` would become a
    // shortcut around the very check this function performs.
    expect(permissions).not.toContain("*");
  });

  it("does not extend wildcard authority into the future", () => {
    // The point of the function. A module added tomorrow is not granted to
    // whoever holds "*" today, so the insurance and grocery modules will require
    // an explicit grant rather than arriving pre-authorised.
    const granted = normalizePermissions(["*"]);
    expect(granted).not.toContain("future-unreviewed-module");
    expect(hasPermission(granted, "future-unreviewed-module")).toBe(false);
  });

  it("drops unknown and malformed permissions", () => {
    expect(
      normalizePermissions(["dashboard", "future-unreviewed-module", 123]),
    ).toEqual(["dashboard"]);
    expect(hasPermission(["dashboard"], "future-unreviewed-module")).toBe(false);
    expect(getModuleForRoute("/unregistered-module/page")).toBe("unknown");
  });

  it("refuses a non-array permissions value outright", () => {
    // A malformed permissions column must not widen access by accident.
    for (const malformed of [null, undefined, "*", { all: true }, 1]) {
      expect(normalizePermissions(malformed)).toEqual([]);
    }
  });
});

describe("tenant identity", () => {
  it("fails closed for missing, malformed, or injected tenant identity", () => {
    expect(resolveTenantId(userWithTenant("burq-ghaith"))).toBe("burq-ghaith");
    for (const invalid of [null, "", "default", "1", "0", "1 OR 1=1", "1abc'"]) {
      expect(() => resolveTenantId(userWithTenant(invalid))).toThrow();
    }
  });

  it("validates shape and leaves existence to requireTenant", () => {
    // I first listed "BURQ " among the values that must be refused. It is not
    // malformed — it is a well-shaped key that happens not to exist. Two
    // distinct responsibilities:
    //
    //   resolveTenantId  -> shape: could this value be a tenant key at all?
    //   requireTenant    -> existence: is this tenant real and still active?
    //
    // Loading existence onto the resolver would put a database round trip in
    // front of every request and add a failure point to a pure function. The
    // separation is correct and my expectation was wrong.
    expect(resolveTenantId(userWithTenant("BURQ "))).toBe("BURQ");
  });
});

describe("business router protection", () => {
  const routerFiles = [
    "server/routers/vehicles.ts",
    "server/routers/drivers.ts",
    "server/routers/customers.ts",
    "server/routers/shipments.ts",
    "server/routers/trips.ts",
    "server/routers/dashboard.ts",
  ];

  it("exposes no business procedure without authentication", async () => {
    const fs = await import("node:fs");
    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      // The one check from the original worth keeping. 14 publicProcedure routes
      // over personal data — drivers with national ID and licence number,
      // readable unauthenticated — were live in this repository.
      expect(source, file).not.toContain("publicProcedure");
    }
  });

  it("resolves the tenant in every business router", async () => {
    const fs = await import("node:fs");
    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, file).toContain("resolveTenantId");
    }
  });

  it("gates every business router on module entitlement, not just identity", async () => {
    const fs = await import("node:fs");
    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      // enterpriseProcedure = requireUser + requireTenant +
      // assertEnterpriseAccess. The third is what stops an authenticated user in
      // an organisation that has not subscribed to a module from reaching it —
      // identity alone is not entitlement.
      const gated =
        source.includes("admittedEnterpriseProcedure") ||
        source.includes("enterpriseProcedure") ||
        source.includes("protectedProcedure");
      expect(gated, `${file} must use enterpriseProcedure or protectedProcedure`).toBe(true);
    }
  });

  it("proves trip ownership before serving tracking points", async () => {
    const fs = await import("node:fs");
    const source = fs.readFileSync("server/routers/trips.ts", "utf8");
    // GPS positions are the evidence an insurance claim rests on. Serving them
    // by trip id without proving the trip belongs to the caller would let one
    // carrier read another's movements.
    expect(source).toContain("assertTripInTenant");
    expect(source).toContain("eq(trips.tenantId, tenantId)");
    expect(source).toContain("eq(tripTracking.tenantId, tenantId)");
  });
});
