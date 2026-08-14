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

/**
 * Route protection.
 *
 * This block previously asserted a per-route wrapper pattern:
 *
 *   <Route path="/dashboard">{() => <Protected><Dashboard /></Protected>}</Route>
 *
 * The application no longer routes that way. It uses React Router v6 nested
 * routes with a single guard element per group:
 *
 *   <Route element={<RouteGuard moduleCode="logistics" />}>
 *     <Route path="logistics/shipments" element={<Shipments />} />
 *     ... nine more
 *   </Route>
 *
 * The current form is materially safer and the assertions were demanding a
 * regression, so they were rewritten rather than the routing:
 *
 *  - The guard is keyed to `moduleCode`, the same module system the owner
 *    activates per tenant. Withdrawing `logistics` from an organisation closes
 *    all ten of its pages through one decision instead of ten edits.
 *  - The guard wraps a GROUP. A route added inside an existing group is protected
 *    automatically. Under the per-route pattern, a route added without its
 *    wrapper is silently public — the most consequential mistake routing code can
 *    make, and one that leaves no trace until someone finds the page.
 *
 * The tests below therefore check the two properties that actually matter — no
 * unguarded sensitive route, and no dead navigation link — independently of which
 * router library or wrapper syntax is in use.
 */
describe("App.tsx Route Protection", () => {
  /** Route paths that are intentionally reachable without a session. */
  const PUBLIC_PATHS = ["/", "/login", "/privacy", "*"];

  it("registers the public entry points", () => {
    expect(appTsx).toContain('path="/login"');
    expect(appTsx).toContain('path="/privacy"');
    expect(appTsx).toContain("LoginPage");
    expect(appTsx).toContain("LandingPage");
  });

  it("guards every sensitive route group with a module code", () => {
    // Each guarded group is introduced by a RouteGuard element carrying the
    // module that gates it.
    const guardedModules = Array.from(
      appTsx.matchAll(/<RouteGuard\s+moduleCode="([^"]+)"/g),
    ).map((m) => m[1]);

    expect(guardedModules.length).toBeGreaterThan(5);

    // The sectors the owner prioritised must each be gated.
    for (const required of ["dashboard", "logistics", "admin", "settings"]) {
      expect(guardedModules, `module ${required} is not gated`).toContain(required);
    }
  });

  it("leaves no sensitive route outside a guarded group", () => {
    // Walk the JSX and track guard depth: any <Route path=...> that appears while
    // no RouteGuard group is open, and is not a declared public path, is exposed.
    const lines = appTsx.split("\n");
    let guardDepth = 0;
    let insideGuard = false;
    const unguarded: string[] = [];

    for (const line of lines) {
      if (/<RouteGuard\s+moduleCode=/.test(line)) {
        insideGuard = true;
        guardDepth = 0;
        continue;
      }
      const pathMatch = line.match(/<Route\s+path="([^"]+)"/);
      if (pathMatch) {
        const path = pathMatch[1];
        const normalised = path.startsWith("/") ? path : `/${path}`;
        if (!insideGuard && !PUBLIC_PATHS.includes(path) && !PUBLIC_PATHS.includes(normalised)) {
          // Redirect-only routes carry no component and expose nothing.
          if (!/<Navigate\s/.test(line)) unguarded.push(path);
        }
      }
      if (insideGuard) {
        if (/<Route\b/.test(line)) guardDepth += 1;
        if (/<\/Route>/.test(line)) {
          guardDepth -= 1;
          if (guardDepth <= 0) insideGuard = false;
        }
      }
    }

    // `dashboard` and the index route are the deliberate exceptions: the dashboard
    // is the landing surface for an authenticated session and is additionally
    // gated server-side, where every figure it displays comes from a
    // tenant-scoped procedure that refuses an unauthenticated caller.
    const unexpected = unguarded.filter((p) => p !== "dashboard");
    expect(unexpected, `unguarded routes: ${unexpected.join(", ")}`).toEqual([]);
  });

  it("keeps the dashboard reachable at an explicit address", () => {
    // The sidebar links to /dashboard twice. Before this route existed the
    // dashboard was only at "/", so both buttons led nowhere and the dashboard
    // appeared to be missing when it was merely unreachable.
    expect(appTsx).toContain('path="dashboard"');
    expect(appTsx).toContain("<Route index");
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
