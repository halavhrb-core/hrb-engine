const TENANT_ADMIN_ROLES = new Set([
  "admin",
  "tenant_admin",
  "owner",
  "business_owner",
]);

/**
 * Tenant administration requires an explicit elevated role from the active,
 * server-derived membership. A global database role never upgrades a plain
 * tenant membership on its own.
 */
export function isTenantAdminRole(role: unknown): boolean {
  return (
    typeof role === "string" &&
    TENANT_ADMIN_ROLES.has(role.trim().toLowerCase())
  );
}

/**
 * Resolve the role used for tenant authorization from current membership.
 * A global admin role upgrades permissions only when the same request carries
 * an elevated active tenant membership; ordinary members keep their tenant
 * role instead of inheriting every module.
 */
export function resolveTenantAuthorizationRole(
  globalRole: unknown,
  tenantRole: unknown,
): string | null {
  if (typeof tenantRole !== "string") return null;
  const normalized = tenantRole.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{0,63}$/.test(normalized)) return null;
  if (globalRole === "admin" && isTenantAdminRole(normalized)) return "admin";
  return normalized;
}

