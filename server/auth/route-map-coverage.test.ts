/**
 * REGRESSION GUARD — every routed address must be registered for permission.
 *
 * The failure this prevents is silent and was observed in production behaviour.
 *
 * checkRouteAccess ends with:
 *
 *     const module = getModuleForRoute(route);
 *     if (module === "unknown") return false;
 *
 * That default is correct: an address the permission map does not recognise must
 * not inherit authority. But it has a consequence that is easy to miss. Adding a
 * <Route> to App.tsx without adding the same path to ROUTE_MODULE_MAP produces a
 * page that renders "غير مصرح بالدخول" to *every* account — including the
 * platform owner holding all twenty-two permissions. Nothing logs an error. The
 * build passes, the tests pass, the route exists, and the page is unreachable.
 *
 * This is exactly what happened when twenty-eight previously-orphaned pages were
 * given addresses: /hub rendered an authorisation refusal to the owner because
 * the path had a route but no permission mapping.
 *
 * This test reads App.tsx, extracts the paths actually routed, and asserts each
 * one resolves to a known module. It fails on the next unmapped route rather than
 * leaving the discovery to whoever opens the page.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getModuleForRoute } from "./rbac";

const APP_TSX = path.resolve(process.cwd(), "client/src/App.tsx");

/**
 * Paths that are intentionally NOT permission-mapped, with the reason each is
 * exempt. Anything not on this list must be mapped.
 */
const INTENTIONALLY_UNMAPPED = new Set<string>([
  // Resolved ahead of the session gate in AppContent; no authenticated identity
  // exists yet, so a permission lookup would be meaningless.
  "login",
  "auth/callback",
  "oauth/callback",
  // React Router's catch-all, not an address.
  "*",
  // Index route of the authenticated shell, mapped as "/".
  "",
  // External beneficiary portal. It is authenticated by AppContent and its data
  // route enforces tenant + explicit account-to-customer access; it must not be
  // classified as the tenant's fleet permission.
  "m/client",
  "client",
]);

function extractRoutedPaths(source: string): string[] {
  const paths: string[] = [];
  const pattern = /<Route\s+[^>]*path="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const value = match[1];
    if (value !== undefined) paths.push(value);
  }
  return paths;
}

describe("route permission map coverage", () => {
  const source = fs.readFileSync(APP_TSX, "utf8");
  const routed = extractRoutedPaths(source);

  it("finds routes to check", () => {
    // A parsing regression would make this suite vacuously green.
    expect(routed.length).toBeGreaterThan(50);
  });

  it("maps every routed path to a known permission module", () => {
    const unmapped: string[] = [];

    for (const routePath of routed) {
      if (INTENTIONALLY_UNMAPPED.has(routePath)) continue;
      // Parameterised segments (:id) resolve through the longest static prefix,
      // which is how getModuleForRoute already treats nested addresses.
      const probe = `/${routePath.replace(/:[^/]+/g, "1")}`;
      if (getModuleForRoute(probe) === "unknown") unmapped.push(routePath);
    }

    expect(
      unmapped,
      `These paths have a <Route> but no ROUTE_MODULE_MAP entry, so canAccessRoute ` +
        `denies them for every role including the platform owner. Add each to ` +
        `ROUTE_MODULE_MAP in server/auth/rbac.ts, mapped to the module whose data ` +
        `the page reads: ${unmapped.join(", ")}`,
    ).toEqual([]);
  });

  it("keeps the unknown-route default closed", () => {
    // The guard above is only meaningful while an unmapped route is denied.
    expect(getModuleForRoute("/this/address/does/not/exist")).toBe("unknown");
  });
});
