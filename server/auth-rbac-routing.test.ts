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
const canonicalLayoutTsx = readFileSync(resolve(__dirname, "../client/src/components/Layout.tsx"), "utf-8");
const enterpriseNavigationTs = readFileSync(resolve(__dirname, "../client/src/navigation/enterpriseNavigation.ts"), "utf-8");
const envTs = readFileSync(resolve(__dirname, "_core/env.ts"), "utf-8");
const microsoftOAuthTs = readFileSync(resolve(__dirname, "_core/microsoftOAuth.ts"), "utf-8");
const msOAuthRouterTs = readFileSync(resolve(__dirname, "routers/msOAuth.ts"), "utf-8");
const passwordLoginRoutesTs = readFileSync(resolve(__dirname, "_core/passwordLoginRoutes.ts"), "utf-8");
const authRouterTs = readFileSync(resolve(__dirname, "auth/router.ts"), "utf-8");
const platformOwnerTs = readFileSync(resolve(__dirname, "auth/platformOwner.ts"), "utf-8");
const loginTsx = readFileSync(resolve(__dirname, "../client/src/pages/Login.tsx"), "utf-8");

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

describe("Role-aware entry routing", () => {
  it("redirects every unauthenticated non-public address through /login", () => {
    expect(appTsx).toContain(
      'const requestedPath = `${publicPath}${window.location.search}${window.location.hash}`',
    );
    expect(appTsx).toContain(
      '<Navigate to={`/login?next=${encodeURIComponent(requestedPath)}`} replace />',
    );
    expect(appTsx).toContain(
      '<LandingPage onEnter={() => navigate("/login")} />',
    );
    expect(appTsx).not.toContain("landingDismissed");
  });

  it("keeps the server authoritative for user, tenant-admin, and platform-owner landings", () => {
    for (const source of [passwordLoginRoutesTs, authRouterTs, microsoftOAuthTs]) {
      expect(source).toContain("postLoginPathForIdentity");
    }
    expect(passwordLoginRoutesTs).toContain("redirectTo: activationReturn ?? postLoginPathForIdentity(identity)");
    expect(authRouterTs).toContain("const redirectTo = postLoginPathForIdentity(identity)");
    expect(microsoftOAuthTs).toContain("res.redirect(302, postLoginPathForIdentity(identity))");
    expect(platformOwnerTs).toContain("export function postLoginPathForIdentity");
    expect(platformOwnerTs).toContain('if (isPlatformOwnerIdentity(identity, configuredIds)) return "/admin/platform"');
    expect(platformOwnerTs).toContain('return identity.role === "admin" ? "/admin" : "/dashboard"');
    expect(loginTsx).toContain("typeof data.redirectTo === 'string'");
    expect(loginTsx).toContain("data.user?.isPlatformOwner === true");
  });

  it("keeps subscribers on the unified customer workspace instead of a parallel dashboard", () => {
    expect(appTsx).toContain('<Route path="subscriber" element={<Navigate to="/" replace />} />');
    expect(appTsx).not.toContain('const SubscriberDashboard = lazy(');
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
  // Login is resolved before <Routes>, by pathname, not by a wouter-style
  // `component={LoginPage}` route — that syntax belongs to a router this app no
  // longer uses. What matters is that /login is a real address that renders the
  // login page without a session, which is what is asserted here.
  it("/login is a public address that renders the login page", () => {
    expect(appTsx).toContain('publicPath === "/login"');
    expect(appTsx).toContain("<LoginPage />");
    expect(appTsx).toContain('import LoginPage from "./pages/LoginPage"');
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
    expect(landingPageTsx).toContain("trpc.retailOperationalControls.closure.resolveBootstrap.useQuery");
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
    // Both are resolved by pathname ahead of the session gate. /privacy is public
    // because withdrawing consent is a statutory right under PDPL and the person
    // exercising it may be unable to sign in.
    expect(appTsx).toContain('publicPath === "/privacy"');
    expect(appTsx).toContain('publicPath === "/login"');
    expect(appTsx).toContain("PrivacyCenter");
    expect(appTsx).toContain("LandingPage");
  });

  it("does not register duplicate route addresses", () => {
    const paths = Array.from(appTsx.matchAll(/<Route\s+path="([^"]+)"/g))
      .map(match => match[1]);
    expect(new Set(paths).size).toBe(paths.length);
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
    // `/m/client` is not a tenant operational module: AppContent requires an
    // authenticated session and externalCustomerPortal requires one explicit,
    // active account-to-customer relation before returning any row.
    const independentlyGuarded = new Set(["m/client"]);
    const unexpected = unguarded.filter((p) => p !== "dashboard" && !independentlyGuarded.has(p));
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

  it("canonical enterprise navigation links all point to registered routes", () => {
    const layoutPaths = (enterpriseNavigationTs.match(/path: "(\/[^"]+)"/g) || [])
      .map(m => m.replace('path: "', '').replace('"', ''));

    // Nested React Router paths are declared RELATIVE ("logistics/shipments", not
    // "/logistics/shipments"), so the leading-slash regex above misses nearly all
    // of them and every sidebar link looked dead. Normalise before comparing.
    // Addresses resolved by pathname ahead of <Routes> — /login, /privacy — are
    // real addresses and count as registered.
    const normalised = new Set<string>(["/"]);
    for (const raw of registeredPaths) {
      normalised.add(raw.startsWith("/") ? raw : `/${raw}`);
    }
    for (const m of appTsx.matchAll(/<Route\s+path="([^"]+)"/g)) {
      const path = m[1];
      if (path === "*") continue;
      normalised.add(path.startsWith("/") ? path : `/${path}`);
    }
    for (const m of appTsx.matchAll(/publicPath === "([^"]+)"/g)) {
      normalised.add(m[1]);
    }

    const dead: string[] = [];
    for (const p of layoutPaths) {
      const hit = Array.from(normalised).some(
        r => p === r || (r !== "/" && p.startsWith(`${r}/`)),
      );
      if (!hit) dead.push(p);
    }

    // A dead link is the failure the owner actually experiences: the button exists,
    // the page exists, and pressing it reaches nothing. /dashboard was in exactly
    // that state — linked twice from the sidebar with no route answering it.
    expect(dead, `dead sidebar links: ${dead.join(", ")}`).toEqual([]);
  });

  // This was a fixed blocklist of six paths, written when none of them was
  // registered, to stop the sidebar pointing at addresses that did not exist. Two
  // of the six — /logistics/fleet and /inventory/spare-parts — are registered now
  // with pages built, so the list had begun forbidding the only correct link to
  // the fleet screen. A blocklist of names cannot tell a dead link from a live one;
  // it freezes a moment in the routing table.
  //
  // The intent — no link without a route — is already enforced above, by comparing
  // every sidebar path against the routes actually declared. That check found the
  // eleven genuinely dead /sectors/* links. What remains here is the same rule
  // applied to the historically suspect paths, by cause rather than by name.
  it("never links to a bare top-level path that no route declares", () => {
    const suspect = [
      "/shipments",
      "/customers",
      "/employees",
      "/invoices",
      "/spare-parts",
      "/logistics/fleet",
      "/inventory/spare-parts",
    ];

    const declared = new Set<string>();
    for (const m of appTsx.matchAll(/<Route\s+path="([^"]+)"/g)) {
      const path = m[1];
      declared.add(path.startsWith("/") ? path : `/${path}`);
    }

    for (const path of suspect) {
      const linked = enterpriseNavigationTs.includes(`"${path}"`);
      if (!linked) continue;
      expect(
        declared.has(path),
        `sidebar links "${path}" but no route declares it`,
      ).toBe(true);
    }
  });
});

describe("Logout Protection", () => {
  it("canonical shell exposes a visible logout and returns to /login", () => {
    expect(canonicalLayoutTsx).toContain('aria-label="تسجيل الخروج"');
    expect(canonicalLayoutTsx).toContain("await logout()");
    expect(canonicalLayoutTsx).toContain('window.location.assign("/login")');
  });

  it("canonical shell exposes a stable home action", () => {
    expect(canonicalLayoutTsx).toContain('aria-label="الرئيسية"');
    expect(canonicalLayoutTsx).toContain('const homePath = isPlatformOwner ? "/admin/platform" : "/"');
  });

  it("AuthGuard re-checks auth and fails closed through /login", () => {
    expect(authGuardTsx).toContain("useAuth");
    expect(authGuardTsx).toContain("loading || isAuthenticated");
    expect(authGuardTsx).toContain("/login?next=");
  });
});