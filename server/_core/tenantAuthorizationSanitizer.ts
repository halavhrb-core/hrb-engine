export type UnverifiedTenantAuthorization = {
  tenantId?: unknown;
  tenantRole?: unknown;
};

/**
 * Remove legacy tenant authority until a current server-side membership has
 * been resolved. Authentication records still contain a historical tenantId,
 * but that column is not authorization evidence and must never survive a
 * failed, unavailable, revoked, or ambiguous membership lookup.
 */
export function stripUnverifiedTenantAuthorization<T extends object>(
  identity: T,
): Omit<T, "tenantId" | "tenantRole"> {
  const { tenantId: _tenantId, tenantRole: _tenantRole, ...unscopedIdentity } =
    identity as T & UnverifiedTenantAuthorization;
  return unscopedIdentity;
}
