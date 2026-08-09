import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";

export type AuthenticatedTenantUser = User & {
  tenantId?: string | null;
  tenantRole?: string | null;
};

/**
 * Attach exactly one active server-side tenant membership to the authenticated
 * user. No tenant value is accepted from headers, query strings, or the client.
 */
export async function attachTenantMembership<T extends User>(user: T): Promise<AuthenticatedTenantUser> {
  if (user.role === "admin") return user;

  const db = await getDb();
  if (!db) return user;

  const result = await db.execute(sql`
    SELECT tenant_id, tenant_role
    FROM tenant_memberships
    WHERE user_open_id = ${user.openId}
      AND status = 'active'
    ORDER BY created_at DESC
    LIMIT 2
  `);

  if (result.rows.length !== 1) return user;
  const row = result.rows[0] as { tenant_id?: unknown; tenant_role?: unknown };
  const tenantId = typeof row.tenant_id === "string" ? row.tenant_id.trim() : "";
  const tenantRole = typeof row.tenant_role === "string" ? row.tenant_role.trim() : "member";

  if (!tenantId) return user;
  return Object.assign({}, user, { tenantId, tenantRole });
}
