import { isPlatformSupportIdentity } from "../auth/platformSupport";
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
  if (user.status !== "active") throw new Error("Inactive account");
  // Platform users have a separate, reserved scope and no subscriber privileges.
  if (isPlatformSupportIdentity(user)) {
    return Object.assign({}, user, { tenantId: "platform", tenantRole: null });
  }
  const db = await getDb();
  if (!db) throw new Error("Membership service unavailable");
  const result = await db.execute(sql`
    SELECT m.tenant_id, m.tenant_role, t.is_active
    FROM tenant_memberships m
    LEFT JOIN tenants t ON t.id = m.tenant_id
    WHERE m.user_open_id = ${user.openId} AND m.status = 'active'
    LIMIT 2
  `);
  const row = result.rows[0] as {tenant_id?: unknown; tenant_role?: unknown; is_active?: unknown} | undefined;
  const tenantId = typeof row?.tenant_id === "string" ? row.tenant_id.trim() : "";
  const tenantRole = typeof row?.tenant_role === "string" ? row.tenant_role.trim() : "";
  if (result.rows.length !== 1 || row?.is_active !== true || !tenantRole ||
      !tenantId || /^(?:platform|default|1)$/i.test(tenantId) || tenantId !== user.tenantId) {
    throw new Error("No unambiguous active membership");
  }
  return Object.assign({}, user, { tenantId, tenantRole });
}
