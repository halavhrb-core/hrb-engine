/**
 * Global platform control addresses. These paths are never tenant-admin routes:
 * a tenant administrator may manage their own people and configuration, but may
 * not enumerate tenants, operate platform infrastructure, or configure shared
 * platform services. The server enforces this list; the client only uses the
 * capability returned by the server to avoid showing controls that will be refused.
 */
export const PLATFORM_OWNER_ROUTE_PREFIXES = [
  "/pricing",
  "/templates",
  "/admin/platform",
  "/admin/integrations",
  "/admin/smart-capture-readiness",
  "/admin/modules",
  "/admin/tenants",
  "/admin/subscription-control",
  "/admin/command-center",
  "/admin/platform-monitor",
  "/admin/readiness-overview",
  "/admin/agent-console",
  "/admin/source-manager",
  "/admin/activity-log",
  "/command",
  "/subscriptions-vault",
  "/sectors/ai",
  "/settings/ai-providers",
  "/settings/microsoft-oauth",
] as const;

function normalizedRoute(route: string): string {
  const pathname = route.split("?", 1)[0]?.split("#", 1)[0] || "/";
  if (pathname === "/") return "/";
  return `/${pathname.split("/").filter(Boolean).join("/")}`;
}

export function isPlatformOwnerRoute(route: string): boolean {
  const normalized = normalizedRoute(route);

  // The exact AI root is now a tenant-governed business-service surface.
  // Historical/deep AI control paths remain platform-owner-only.
  if (normalized === "/sectors/ai") return false;
  if (normalized.startsWith("/sectors/ai/")) return true;

  return PLATFORM_OWNER_ROUTE_PREFIXES.some(prefix =>
    normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/** Scope-correct replacement for the tenant AI link previously sent to owners. */
export function platformOwnerContentDestination(route: string): string | undefined {
  return normalizedRoute(route) === "/sectors/ai" ? "/admin/platform/content" : undefined;
}
