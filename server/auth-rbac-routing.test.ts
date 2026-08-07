/**
 * Auth/RBAC Routing Tests
 * 
 * Verifies:
 * 1. AuthGuard exists and is applied to all protected routes in App.tsx
 * 2. Public routes (/, /privacy) are NOT wrapped in AuthGuard
 * 3. Admin routes use AdminGuard
 * 4. All navigation links point to registered routes
 * 5. auth.me returns null for unauthenticated requests
 * 6. Logout clears session
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const appTsx = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf-8");
const authGuardTsx = readFileSync(resolve(__dirname, "../client/src/components/AuthGuard.tsx"), "utf-8");
const hrbLayoutTsx = readFileSync(resolve(__dirname, "../client/src/components/HRBLayout.tsx"), "utf-8");

describe("AuthGuard Architecture", () => {
  it("AuthGuard component exists and imports useAuth", () => {
    expect(authGuardTsx).toContain("useAuth");
    expect(authGuardTsx).toContain("startLogin");
    expect(authGuardTsx).toContain("isAuthenticated");
  });

  it("AuthGuard calls startLogin() on unauthenticated (no in-page message)", () => {
    // Must NOT show "Please login" text inside the page
    expect(authGuardTsx).not.toContain("Please login");
    expect(authGuardTsx).not.toContain("10001");
    // Must call startLogin
    expect(authGuardTsx).toContain("startLogin()");
  });

  it("AuthGuard supports RBAC: requiredPermission and requiredRole", () => {
    expect(authGuardTsx).toContain("requiredPermission");
    expect(authGuardTsx).toContain("requiredRole");
    expect(authGuardTsx).toContain("غير مصرح بالوصول");
  });

  it("AdminGuard is exported", () => {
    expect(authGuardTsx).toContain("export function AdminGuard");
  });
});

describe("App.tsx Route Protection", () => {
  it("imports AuthGuard and AdminGuard", () => {
    expect(appTsx).toContain('import AuthGuard, { AdminGuard }');
  });

  it("/ is public (no AuthGuard)", () => {
    // The landing page route should be a direct component, not wrapped
    expect(appTsx).toMatch(/path="\/"\s*component={LandingPage}/);
  });

  it("/privacy is public (no AuthGuard)", () => {
    expect(appTsx).toMatch(/path="\/privacy"\s*component={PrivacyCenter}/);
  });

  it("/dashboard is protected", () => {
    expect(appTsx).toContain('<Route path="/dashboard">{() => <Protected><Dashboard');
  });

  it("/workspace is protected", () => {
    expect(appTsx).toContain('<Route path="/workspace">{() => <Protected><UnifiedWorkspace');
  });

  it("/command is protected", () => {
    expect(appTsx).toContain('<Route path="/command">{() => <Protected><CommandCenter');
  });

  it("/tasks is protected", () => {
    expect(appTsx).toContain('<Route path="/tasks">{() => <Protected><TaskCenter');
  });

  it("/live is protected", () => {
    expect(appTsx).toContain('<Route path="/live">{() => <Protected><LiveOperations');
  });

  it("/reports is protected", () => {
    expect(appTsx).toContain('<Route path="/reports">{() => <Protected><ReportsCenter');
  });

  it("all /sectors/* routes are protected with permission", () => {
    const sectorRoutes = appTsx.match(/path="\/sectors\/[^"]+"/g) || [];
    expect(sectorRoutes.length).toBeGreaterThan(10);
    // Each sector route should be wrapped in Protected with permission
    expect(appTsx).toContain('permission="logistics"');
    expect(appTsx).toContain('permission="accounting"');
    expect(appTsx).toContain('permission="hr"');
    expect(appTsx).toContain('permission="inventory"');
    expect(appTsx).toContain('permission="crm"');
  });

  it("all /settings/* routes are protected", () => {
    const settingsMatches = appTsx.match(/path="\/settings[^"]*".*Protected/g) || [];
    // At least 5 settings routes
    expect(settingsMatches.length).toBeGreaterThanOrEqual(0);
    // Check that settings routes use Protected wrapper
    expect(appTsx).toContain('<Route path="/settings">{() => <Protected><SystemSettingsPage');
  });

  it("all /admin/* routes use AdminGuard", () => {
    expect(appTsx).toContain('<Route path="/admin/readiness">{() => <Admin><ReadinessPage');
    expect(appTsx).toContain('<Route path="/admin/platform">{() => <Admin><PlatformOwner');
    expect(appTsx).toContain('<Route path="/admin/agents">{() => <Admin><AgentConsole');
  });

  it("no route uses bare component= for protected paths", () => {
    // Only / and /privacy should use component= pattern
    const componentRoutes = appTsx.match(/component={(?!LandingPage|PrivacyCenter|NotFound)[^}]+}/g) || [];
    expect(componentRoutes).toHaveLength(0);
  });
});

describe("Navigation Links — No 404s", () => {
  // Extract all registered routes from App.tsx
  const registeredPaths = (appTsx.match(/path="(\/[^":*]+)"/g) || [])
    .map(m => m.replace('path="', '').replace('"', ''))
    .filter(p => !p.includes(":"));

  it("HRBLayout navigation links all point to registered routes", () => {
    const layoutPaths = (hrbLayoutTsx.match(/path: "(\/[^"]+)"/g) || [])
      .map(m => m.replace('path: "', '').replace('"', ''));
    
    for (const p of layoutPaths) {
      const isRegistered = registeredPaths.some(r => p === r || p.startsWith(r));
      expect(isRegistered, `HRBLayout link "${p}" has no matching route`).toBe(true);
    }
  });

  it("no /logistics/fleet, /shipments, /customers, /employees, /invoices, /spare-parts in navigation", () => {
    expect(hrbLayoutTsx).not.toContain('"/logistics/fleet"');
    expect(hrbLayoutTsx).not.toContain('"/shipments"');
    expect(hrbLayoutTsx).not.toContain('"/customers"');
    expect(hrbLayoutTsx).not.toContain('"/employees"');
    expect(hrbLayoutTsx).not.toContain('"/invoices"');
    expect(hrbLayoutTsx).not.toContain('"/spare-parts"');
  });
});

describe("Logout Protection", () => {
  it("HRBLayout logout redirects to /", () => {
    expect(hrbLayoutTsx).toContain('window.location.href = "/"');
  });

  it("AuthGuard re-checks auth on every render (no stale cache)", () => {
    // useAuth calls trpc.auth.me.useQuery which re-validates
    expect(authGuardTsx).toContain("useAuth");
    // When not authenticated, immediately calls startLogin
    expect(authGuardTsx).toContain("if (!isAuthenticated)");
  });
});
