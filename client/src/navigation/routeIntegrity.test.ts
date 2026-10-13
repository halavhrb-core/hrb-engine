import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve } from "path";
import { ENTERPRISE_NAVIGATION } from "./enterpriseNavigation";

const root = process.cwd();
const appSource = readFileSync(resolve(root, "client/src/App.tsx"), "utf8");

function normalizePath(path: string): string {
  if (path === "/") return "/";
  return `/${path.split("/").filter(Boolean).join("/")}`;
}

function routePatterns(): string[] {
  const patterns = new Set<string>(["/"]);

  for (const match of appSource.matchAll(/<Route\s+path="([^"]+)"/g)) {
    const path = match[1];
    if (path === "*") continue;
    const wildcard = path.endsWith("/*");
    const normalized = normalizePath(wildcard ? path.slice(0, -2) : path);
    patterns.add(wildcard ? `${normalized}/*` : normalized);
  }

  // /login and /privacy are resolved by pathname before <Routes>.
  for (const match of appSource.matchAll(/publicPath\s*===\s*"([^"]+)"/g)) {
    patterns.add(normalizePath(match[1]));
  }

  return [...patterns];
}

function resolvesToConcreteRoute(path: string, patterns: readonly string[]): boolean {
  const normalized = normalizePath(path);
  return patterns.some(pattern => {
    if (pattern === normalized) return true;
    if (!pattern.endsWith("/*")) return false;
    const base = pattern.slice(0, -2);
    return normalized === base || normalized.startsWith(`${base}/`);
  });
}

function extractSectorNavigationPaths(): { file: string; path: string }[] {
  const directory = resolve(root, "client/src/pages/sectors");
  const files = readdirSync(directory).filter(name => name.endsWith("Sector.tsx"));
  const result: { file: string; path: string }[] = [];

  for (const file of files) {
    const source = readFileSync(resolve(directory, file), "utf8");
    for (const match of source.matchAll(/path\s*:\s*"([^"]+)"/g)) {
      result.push({ file, path: match[1] });
    }
  }

  return result;
}

describe("route integrity", () => {
  const patterns = routePatterns();

  it("keeps every enterprise-navigation destination on a concrete App route", () => {
    const dead = ENTERPRISE_NAVIGATION
      .flatMap(group => group.items)
      .map(item => item.path)
      .filter(path => !resolvesToConcreteRoute(path, patterns));

    expect(dead, `dead enterprise navigation paths: ${dead.join(", ")}`).toEqual([]);
  });

  it("keeps every sector shortcut on a concrete App route", () => {
    const dead = extractSectorNavigationPaths().filter(
      item => !resolvesToConcreteRoute(item.path, patterns),
    );

    expect(
      dead,
      `dead sector paths: ${dead.map(item => `${item.file}:${item.path}`).join(", ")}`,
    ).toEqual([]);
  });

  it("keeps the beneficiary portal outside the tenant dashboard guard", () => {
    expect(appSource).toContain('<Route path="m/client" element={<ClientView />} />');
    expect(appSource).not.toContain('<Route path="m/client" element={<ClientView />} />\n          </Route>');
  });

  it("keeps legacy accounting and inventory URLs as canonical redirects", () => {
    expect(appSource).toContain('<Route path="sectors/accounting" element={<Navigate to="/accounting" replace />} />');
    expect(appSource).toContain('<Route path="sectors/finance" element={<Navigate to="/accounting" replace />} />');
    expect(appSource).toContain('<Route path="sectors/inventory" element={<Navigate to="/inventory" replace />} />');
    expect(appSource).toContain('<Route path="sectors/warehouse" element={<Navigate to="/inventory" replace />} />');
  });

  it("uses server-issued platform-owner scope and live owner destinations", () => {
    const owner = readFileSync(resolve(root, "client/src/components/OwnerQuickAccess.tsx"), "utf8");
    expect(owner).toContain('access.shell !== "PLATFORM_OWNER"');
    expect(owner).toContain("access.isPlatformOwner !== true");
    expect(owner).not.toContain('from "wouter"');
    expect(owner).not.toContain('role ?? ""');

    for (const path of [
      "admin/platform",
      "admin/agent-console",
      "admin/source-manager",
      "admin/readiness-overview",
      "admin/subscription-control",
    ]) {
      expect(appSource, `missing owner destination ${path}`).toContain(`path="${path}"`);
    }
  });

  it("shows an unknown route rather than silently returning to the dashboard", () => {
    expect(appSource).toContain('<Route path="*" element={<NotFound />} />');
  });

  it("keeps voice destinations on real routes", () => {
    const voice = readFileSync(resolve(root, "client/src/components/VoiceCommand.tsx"), "utf8");
    const dead = [...voice.matchAll(/^\s*\x27[^\x27]+\x27: \x27(\/[^\x27]+)\x27/gm)]
      .map(match => match[1])
      .filter(path => !resolvesToConcreteRoute(path, patterns));
    expect(dead).toEqual([]);
  });

  it("does not mistake the SPA catch-all for a valid business route", () => {
    expect(patterns).not.toContain("/*");
    expect(resolvesToConcreteRoute("/this-route-does-not-exist", patterns)).toBe(false);
  });
});
