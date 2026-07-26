import type { User } from "../../drizzle/schema";

/**
 * Resolve the numeric tenant ID from the user context.
 * Users table stores tenantId as varchar (e.g., "1", "default", null).
 * Business tables use int tenantId.
 * Default to 1 (BURQ tenant) when not resolvable.
 */
export function resolveTenantId(user: User): number {
  if (!user.tenantId) return 1;
  const parsed = parseInt(user.tenantId, 10);
  return isNaN(parsed) ? 1 : parsed;
}
