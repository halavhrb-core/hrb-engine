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
  // Admins are NOT skipped. The early return here used to hand admins back with
  // no tenantId at all, which resolveTenantId then rejected with
  // "لا توجد مؤسسة مفعلة وآمنة مرتبطة بهذا الحساب" — so the more privileged the
  // account, the less of the platform it could reach. The owner account is an
  // admin, so the owner was locked out of every tenant-scoped screen by the very
  // branch meant to privilege them.
  //
  // Skipping the lookup would not be safe either: reads filter by ctx.tenantId,
  // so an admin without one cannot be given a wildcard without abandoning
  // isolation. Admins resolve their tenant exactly like everyone else, through a
  // server-side membership row.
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

// Join the authenticated account and its unique current membership to an
// entitlement (alias s) in the same snapshot that supplies the returned data.
export function activeScopeMember(user: AuthenticatedTenantUser) {
  return sql`
    JOIN tenants t ON t.id = s.tenant_id AND t.is_active = TRUE
    JOIN tenant_memberships m ON m.tenant_id = s.tenant_id
      AND m.user_open_id = ${user.openId} AND m.status = 'active'
      AND m.tenant_role = ${user.tenantRole}
    JOIN users u ON u.openid = m.user_open_id AND u.id = ${user.id}
      AND u.status = 'active' AND u.role = ${user.role}
      AND (u.tenant_id = m.tenant_id OR u.tenant_id = 'default')
      AND NOT EXISTS (
        SELECT 1 FROM tenant_memberships other
        WHERE other.user_open_id = m.user_open_id AND other.status = 'active' AND other.id <> m.id
      )
  `;
}
