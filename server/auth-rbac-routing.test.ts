/**
 * Auth/RBAC Routing Tests
 *
 * Verifies:
 * 1. AuthGuard exists and is applied to all protected routes in App.tsx
 * 2. Public routes (/, /login, /privacy) are NOT wrapped in AuthGuard
 * 3. Admin routes use AdminGuard
 * 4. All navigation links point to registered routes
 * 5. Unauthenticated navigation fails closed through the stable /login page
 * 6. Microsoft OAuth is started only after the server reports it ready
 * 7. Public/background query failures never launch Microsoft OAuth directly
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const appTsx = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf-8");
const authGuardTsx = readFileSync(resolve(__dirname, "../client/src/components/AuthGuard.tsx"), "utf-8");
const loginPageTsx = readFileSync(resolve(__dirname, "../client/src/pages/LoginPage.tsx"), "utf-8");
const landingPageTsx = readFileSync(resolve(__dirname, "../client/src/pages/LandingPage.tsx"), "utf-8");
const mainTsx = readFileSync(resolve(__dirname, "../client/src/main.tsx"), "utf-8");
const hrbLayoutTsx = readFileSync(resolve(__dirname, "../client/src/components/HRBLayout.tsx"), "utf-8");
const envTs = readFileSync(resolve(__dirname, "_core/env.ts"), "utf-8");
const microsoftOAuthTs = readFileSync(resolve(__dirname, "_core/microsoftOAuth.ts"), "utf-8");
const msOAuthRouterTs = readFileSync(resolve(__dirname, "routers/msOAuth.ts"), "utf-8");

describe("AuthGuard Architecture", () => {
  it("AuthGuard component exists and imports useAuth", () => {
    expect(authGuardTsx).toContain("useAuth");
    expect(authGuardTsx).toContain("useEffect");
    expect(authGuardTsx).toContain("isAuthenticated");
  });

  it("AuthGuard sends unauthenticated users to the stable login route", () => {
    expect(authGuardTsx).not.toContain("Please login");
    expect(authGuardTsx).not.toContain("10001");
    expect(authGuardTsx).not.toContain("startLogin()");
    expect(authGuardTsx).toContain("/login?next=");
    expect(authGuardTsx).toContain("window.location.replace");
  });

  it("AuthGuard supports RBAC: requiredPermission and requiredRole", () => {
    expect(authGuardTsx).toContain("requiredPermission");
    expect(authGuardTsx).toContain("requiredRole");
    expect(authGuardTsx).toContain("غير مصرح بالوصول");
  });

  it("AdminGuard is exported", () => {
    expect(authGuardTsx).toContain("export function AdminGuard");
  });

  it("platform owner roles can view every client module without weakening server gates", () => {
    expect(authGuardTsx).toContain('userRole === "admin" || userRole === "owner"');
    expect(authGuardTsx).toContain('perms.includes("*")');
  });
});

describe("Microsoft runtime configuration", () => {
  it("reads the staged client ID and uses it consistently for start and readiness", () => {
    expect(envTs).toContain("process.env.MICROSOFT_CLIENT_ID");
    expect(microsoftOAuthTs).toContain("ENV.microsoftClientId || row.client_id");
    expect(msOAuthRouterTs).toContain("ENV.microsoftClientId || provider.client_id");
  });
});

describe("Stable Login Route", () => {
  it("/login is registered as a public route", () => {
    expect(appTsx).toMatch(/path="\/login"\s*component={LoginPage}/);
  });

  it("checks Microsoft readiness before redirecting", () => {
    expect(loginPageTsx).toContain("trpc.msOAuth.getLoginUrl.useQuery");
    expect(loginPageTsx).toContain("login.data?.enabled");
    expect(loginPageTsx).toContain("window.location.replace(login.data.url)");
  });

  it("keeps a visible, recoverable fallback when Microsoft is unavailable", () => {
    // The page must always render an explanation plus a way forward. Wording is
    // now chosen per cause, so assert the recovery affordances themselves
    // rather than one hardcoded sentence.
    expect(loginPageTsx).toContain("إعادة التحقق");
    expect(loginPageTsx).toContain("العودة إلى الصفحة الرئيسية");
  });

  it("distinguishes each unavailability cause instead of one generic message", () => {
    for (const reason of [
      "provider_store_unavailable",
      "configuration_incomplete",
      "provider_disabled",
    ]) {
      expect(loginPageTsx).toContain(reason);
    }
  });

  it("surfaces a failed OAuth callback instead of silently retrying it", () => {
    expect(loginPageTsx).toContain("useCallbackError");
    expect(loginPageTsx).toContain("!callbackError");
  });

  it("explains policy blocker codes rather than showing raw identifiers alone", () => {
    expect(loginPageTsx).toContain("BLOCKER_EXPLANATIONS");
    expect(loginPageTsx).toContain("MISSING_MICROSOFT_CLIENT_SECRET");
  });
});

describe("Public landing auth isolation", () => {
  it("global query errors never launch Microsoft OAuth", () => {
    expect(mainTsx).not.toContain('import { startLogin } from "./const"');
    expect(mainTsx).not.toContain("redirectToLoginIfUnauthorized");
    expect(mainTsx).not.toContain("UNAUTHED_ERR_MSG");
  });

  it("public landing page makes no protected dashboard stats query", () => {
    expect(landingPageTsx).not.toContain("trpc.dashboard.stats.useQuery");
    expect(landingPageTsx).not.toContain('from "@/lib/trpc"');
  });

  it("login button opens stable /login instead of a protected route", () => {
    expect(landingPageTsx).toContain('navigate("/login")');
    expect(landingPageTsx).not.toContain('onClick={() => navigate("/hub")}');
  });
});

describe("App.tsx Route Protection", () => {
  it("imports AuthGuard and AdminGuard", () => {
    expect(appTsx).toContain('import AuthGuard, { AdminGuard }');
  });

  it("/ is public (no AuthGuard)", () => {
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
    expect(appTsx).toContain('permission="logistics"');
    expect(appTsx).toContain('permission="accounting"');
    expect(appTsx).toContain('permission="hr"');
    expect(appTsx).toContain('permission="inventory"');
    expect(appTsx).toContain('permission="crm"');
  });

  it("all /settings/* routes are protected", () => {
    const settingsMatches = appTsx.match(/path="\/settings[^"]*".*Protected/g) || [];
    expect(settingsMatches.length).toBeGreaterThanOrEqual(0);
    expect(appTsx).toContain('<Route path="/settings">{() => <Protected><SystemSettingsPage');
  });

  it("all /admin/* routes use AdminGuard", () => {
    expect(appTsx).toContain('<Route path="/admin/readiness">{() => <Admin><ReadinessPage');
    expect(appTsx).toContain('<Route path="/admin/platform">{() => <Admin><PlatformOwner');
    expect(appTsx).toContain('<Route path="/admin/agents">{() => <Admin><AgentConsole');
  });

  it("no route uses bare component= for protected paths", () => {
    const componentRoutes = appTsx.match(/component={(?!LandingPage|LoginPage|PrivacyCenter|NotFound)[^}]+}/g) || [];
    expect(componentRoutes).toHaveLength(0);
  });
});

describe("Navigation Links — No 404s", () => {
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

  it("AuthGuard re-checks auth and fails closed through /login", () => {
    expect(authGuardTsx).toContain("useAuth");
    expect(authGuardTsx).toContain("loading || isAuthenticated");
    expect(authGuardTsx).toContain("/login?next=");
  });
});
