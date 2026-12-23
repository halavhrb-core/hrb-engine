import { describe, expect, it } from "vitest";
import { authenticatedDestination, clearLoginIntent, loginIntent, loginScope,
  rememberLoginIntent, sessionCheckPath } from "./specialistLogin";

const central = "https://hrb.it.com";
const login = (query: string) => new URL("/login?" + query, central);
const user = { id: 29, status: "active" };
const scopes = ["farm", "office", "ledger", "house", "sawti"] as const;

function tab(page: URL) {
  const records = new Map<string, string>();
  return {
    location: page,
    records,
    sessionStorage: {
      getItem: (k: string) => records.get(k) ?? null,
      removeItem: (k: string) => records.delete(k),
      setItem: (k: string, value: string) => records.set(k, value),
    },
  };
}

describe("Business account handoff", () => {
  it.each(scopes)("rechecks the central cookie before returning to %s with no parameters", app => {
    const start = login("app=" + app);
    const check = sessionCheckPath(start, "/dashboard");
    expect(check).toBe("/login?app=" + app);
    const key = loginIntent(tab(new URL(check!, central)));
    expect(authenticatedDestination(key, null)).toBeNull();
    expect(authenticatedDestination(key, user)).toBe("https://" + app + ".hrb.it.com/");
  });

  it.each(["/admin/platform", "/admin", "/dashboard"])("resumes %s only once in the initiating tab", path => {
    const sender = tab(login("app=ledger"));
    rememberLoginIntent(sender, 100);
    expect([...sender.records.values()].map(s => JSON.parse(s))).toEqual([{app: "ledger", at: 100}]);
    sender.location = new URL(path, central);
    expect(loginIntent(tab(sender.location), 200)).toBeNull();
    const saved = loginIntent(sender, 200);
    clearLoginIntent(sender);
    expect(loginIntent(sender, 200)).toBeNull();
    expect(authenticatedDestination(saved, user)).toBe("https://ledger.hrb.it.com/");
  });

  it.each(["", "app=business", "app=all", "app=__proto__", "app=constructor", "app=FARM", "app=farm.evil",
    "app=farm&app=office", "app=farm&app=farm", "app=farm&next=https://evil.invalid", "app=//evil.invalid",
    "app=house&access_token=bad", "app=house#secret", "app=house&auth_error=failed", "app=farm&mode=signup",
    "app=ledger&mode=forgot", "next=/inventory/items"])("rejects alternate selectors and carried inputs (%s)", query => {
    expect(loginScope(login(query))).toBeNull();
    expect(sessionCheckPath(login(query), "/admin")).toBeNull();
  });

  it("preserves onboarding, activation and local Business links", () => {
    expect(loginScope(new URL("https://another.invalid/login?app=farm"))).toBeNull();
    expect(loginScope(new URL("/?app=farm", central))).toBeNull();
    for (const path of ["/subscriber", "/activation?retailClosure=example", "/login", "/inventory", "/api", "/dashboard?x=1", "//other"]) {
      const sender = tab(login("app=office"));
      expect(sessionCheckPath(sender.location, path)).toBeNull();
      rememberLoginIntent(sender);
      sender.location = new URL(path, central);
      expect(loginIntent(sender)).toBeNull();
    }
  });

  it("rejects expired, future, tampered and blocked storage without enabling a fallback redirect", () => {
    const sender = tab(login("app=sawti"));
    rememberLoginIntent(sender, 100);
    sender.location = new URL("/dashboard", central);
    expect(loginIntent(sender, 99)).toBeNull();
    expect(loginIntent(sender, 300100)).toBeNull();
    const key = [...sender.records.keys()][0];
    for (const value of ["{", "null", '{"app":"evil.invalid","at":100}', '{"app":"farm","at":"100"}']) {
      sender.records.set(key, value);
      expect(loginIntent(sender, 200)).toBeNull();
    }
    Object.defineProperty(sender, "sessionStorage", { get() { throw new Error("unavailable"); } });
    expect(loginIntent(sender)).toBeNull();
    sender.location = login("app=sawti");
    expect(() => rememberLoginIntent(sender)).not.toThrow();
    expect(loginIntent(sender)).toBe("sawti");
  });

  it("does not hand off a missing or inactive identity", () => {
    for (const status of ["pending", "suspended", "disabled", ""]) {
      expect(authenticatedDestination("farm", { ...user, status })).toBeNull();
    }
    expect(authenticatedDestination(null, user)).toBeNull();
    expect(authenticatedDestination("house", { ...user, id: -1 })).toBeNull();
    expect(authenticatedDestination("house", undefined)).toBeNull();
  });
});
