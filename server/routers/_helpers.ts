import type { User } from "../../drizzle/schema";
/**
 * Resolve the numeric tenant ID from the user context.
 * Default to 1 (BURQ tenant) when not resolvable.
 */
export function resolveTenantId(user: User): number {
  const anyUser = user as unknown as { tenantId?: string | number | null };
  if (!anyUser.tenantId) return 1;
  const parsed = parseInt(String(anyUser.tenantId), 10);
  return isNaN(parsed) ? 1 : parsed;
}
