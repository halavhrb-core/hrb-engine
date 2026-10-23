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
