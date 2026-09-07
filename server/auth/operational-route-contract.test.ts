import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getModuleForRoute } from "./rbac";

const ROOT = resolve(process.cwd());

function read(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), "utf8");
}

function appRoutePatterns(): string[] {
  const source = read("client/src/App.tsx");
  return Array.from(source.matchAll(/<Route\s+path="([^"]+)"/g), match => {
    const raw = match[1]!;
    return raw.startsWith("/") ? raw : `/${raw}`;
  });
}

function routeExists(target: string, patterns: readonly string[]): boolean {
  if (target === "/") return true;
  return patterns.some(pattern => {
    if (pattern === target) return true;
    if (!pattern.endsWith("/*")) return false;
    const prefix = pattern.slice(0, -2);
    return target === prefix || target.startsWith(`${prefix}/`);
  });
}

function literalTargets(relativePath: string): string[] {
  const source = read(relativePath);
  const targets = [
    ...Array.from(source.matchAll(/\bpath:\s*["']([^"']+)["']/g), match => match[1]!),
    ...Array.from(source.matchAll(/\broute:\s*["']([^"']+)["']/g), match => match[1]!),
  ];
  return Array.from(new Set(targets.filter(target => target.startsWith("/"))));
}

const UI_REGISTRIES = [
  "client/src/navigation/enterpriseNavigation.ts",
  "client/src/pages/SectorHub.tsx",
  "client/src/pages/sectors/LogisticsSector.tsx",
  "client/src/pages/sectors/HRSector.tsx",
  "client/src/pages/sectors/RetailSector.tsx",
  "client/src/pages/sectors/CRMSector.tsx",
  "client/src/pages/sectors/ProjectsSector.tsx",
  "client/src/pages/sectors/MonitoringSector.tsx",
  "client/src/pages/sectors/MaintenanceSector.tsx",
  "client/src/pages/sectors/IntegrationsSector.tsx",
  "client/src/pages/sectors/AISector.tsx",
] as const;

const AUTH_ENTRY_FILES = [
  "server/_core/passwordLoginRoutes.ts",
  "server/auth/router.ts",
  "server/_core/microsoftOAuth.ts",
] as const;

describe("operational route contract", () => {
  it("keeps every registered UI target addressable by App.tsx", () => {
    const patterns = appRoutePatterns();
    const missing = UI_REGISTRIES.flatMap(file =>
      literalTargets(file)
        .filter(target => !routeExists(target, patterns))
        .map(target => `${file}: ${target}`),
    );
    expect(missing).toEqual([]);
  });

  it("keeps high-risk route permissions aligned with their guarded capabilities", () => {
    expect(getModuleForRoute("/command")).toBe("admin");
    // Tenant AI service routes are deliberately separated from platform-owner admin.
    // Granular prepare/execute/approve permissions are enforced by the AI services router.
    expect(getModuleForRoute("/sectors/ai/logistics")).toBe("ai_services");
    expect(getModuleForRoute("/sectors/audit-readiness")).toBe("accounting");
    // The beneficiary portal is not a fleet workspace. It is guarded by the
    // authenticated externalCustomerPortal procedure and an explicit customer link.
    expect(getModuleForRoute("/m/client")).toBe("unknown");
    expect(getModuleForRoute("/client")).toBe("unknown");
    expect(getModuleForRoute("/sectors/maintenance")).toBe("inventory");
  });

  it("uses one server-authoritative landing resolver across all login methods", () => {
    for (const file of AUTH_ENTRY_FILES) {
      const source = read(file);
      expect(source, file).toContain("postLoginPathForIdentity");
      expect(source, file).not.toMatch(/\?\s*["']\/command["']/);
    }

    const ownerIdentity = read("server/auth/platformOwner.ts");
    expect(ownerIdentity).toContain('return "/admin/platform"');
    expect(ownerIdentity).toContain('identity.role === "admin" ? "/admin" : "/dashboard"');
  });
});
