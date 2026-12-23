import { apps, originOf, type AppScope } from "../../../shared/app-scopes.mjs";

type Specialist = Exclude<AppScope, "business">;
type Entry = Pick<Location, "origin" | "pathname" | "search" | "hash">;
type Browser = { location: Entry; sessionStorage: Pick<Storage, "getItem" | "removeItem" | "setItem"> };
const intentKey = "hrb.sso.return.v1";
const lifetime = 5 * 60_000;
const entryPaths = new Set(["/dashboard", "/admin", "/admin/platform"]);

function specialist(value: unknown): value is Specialist {
  return typeof value === "string" && value !== "business" && Object.hasOwn(apps, value);
}

// Only a named app may request sign-in. This cannot switch the Business bundle,
// determine a tenant, confer a permission, or set an arbitrary return URL.
export function loginScope(page: Entry): Specialist | null {
  if (page.origin !== originOf("business") || page.pathname !== "/login" || page.hash) return null;
  const params = new URLSearchParams(page.search);
  if ([...params.keys()].some(k => k !== "app" && k !== "mode")) return null;
  const choices = params.getAll("app");
  const modes = params.getAll("mode");
  if (modes.length > 1 || (modes.length && modes[0] !== "login")) return null;
  return choices.length === 1 && specialist(choices[0]) ? choices[0] : null;
}

export function clearLoginIntent(browser: Browser) {
  try { browser.sessionStorage.removeItem(intentKey); } catch { /* Storage may be disabled. */ }
}

// Hand off only the destination code and timestamp to this tab's OAuth
// callback. Provider state, cookies and credentials stay with the engine.
export function rememberLoginIntent(browser: Browser, now = Date.now()) {
  clearLoginIntent(browser);
  const app = loginScope(browser.location);
  if (!app) return;
  try {
    browser.sessionStorage.setItem(intentKey, JSON.stringify({ app, at: now }));
  } catch { /* Continue with the normal provider login when storage is unavailable. */ }
}

export function loginIntent(browser: Browser, now = Date.now()): Specialist | null {
  const page = browser.location;
  if (page.pathname === "/login") return loginScope(page);
  // Google and Microsoft callbacks use postLoginPathForIdentity. Never
  // override onboarding, account recovery or a business deep link.
  if (page.origin !== originOf("business") || !entryPaths.has(page.pathname) || page.search || page.hash) return null;
  try {
    const record = JSON.parse(browser.sessionStorage.getItem(intentKey) ?? "null");
    if (!specialist(record?.app) || !Number.isSafeInteger(record.at)) return null;
    return record.at <= now && now - record.at < lifetime ? record.app : null;
  } catch {
    return null;
  }
}

// Password and OTP logins reload the fixed central entry first. A successful
// POST alone cannot complete the handoff. auth.me must see the signed cookie.
export function sessionCheckPath(page: Entry, serverPath: unknown): string | null {
  const scope = loginScope(page);
  return scope && typeof serverPath === "string" && entryPaths.has(serverPath)
    ? "/login?app=" + scope : null;
}

export function authenticatedDestination(
  app: Specialist | null,
  session: { id: number; status: string } | null | undefined,
): string | null {
  if (!specialist(app) || session?.status !== "active" || !Number.isSafeInteger(session.id) || session.id <= 0) return null;
  return originOf(app) + "/";
}
