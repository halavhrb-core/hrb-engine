import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";
import { stripUnverifiedTenantAuthorization } from "./tenantAuthorizationSanitizer";

export type AuthenticatedTenantUser = Omit<User, "tenantId"> & {
  tenantId?: string | null;
  tenantRole?: string | null;
};

export type ActiveTenantAuthorization = {
  tenantId: string;
  tenantRole: string;
};

/**
 * Resolve exactly one current active membership for an Express access-token
 * boundary. Multiple active rows remain ambiguous and fail closed, matching
 * the tRPC request-context contract.
 */
export async function resolveActiveTenantAuthorization(
  userId: number,
  expectedTenantId: string,
): Promise<ActiveTenantAuthorization | null> {
  const normalizedTenantId = expectedTenantId.trim();
  if (!Number.isSafeInteger(userId) || userId <= 0 || !normalizedTenantId) {
    return null;
  }

  const db = await getDb();
  if (!db) return null;

  const result = await db.execute(sql`
    SELECT tm.tenant_id, tm.tenant_role
    FROM tenant_memberships tm
    INNER JOIN users u ON u.openid = tm.user_open_id
    WHERE u.id = ${userId}
      AND tm.status = 'active'
    ORDER BY tm.created_at DESC
    LIMIT 2
  `);

  if (result.rows.length !== 1) return null;
  const row = result.rows[0] as { tenant_id?: unknown; tenant_role?: unknown };
  const tenantId = typeof row.tenant_id === "string" ? row.tenant_id.trim() : "";
  const tenantRole =
    typeof row.tenant_role === "string" ? row.tenant_role.trim() : "";
  if (tenantId !== normalizedTenantId || !tenantRole) return null;
  return { tenantId, tenantRole };
}

/**
 * Attach exactly one active server-side tenant membership to the authenticated
 * user. No tenant value is accepted from headers, query strings, or the client.
 */
export async function attachTenantMembership<T extends User>(user: T): Promise<AuthenticatedTenantUser> {
  const unscopedUser = stripUnverifiedTenantAuthorization(
    user,
  ) as AuthenticatedTenantUser;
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
  if (!db) return unscopedUser;

  const result = await db.execute(sql`
    SELECT tenant_id, tenant_role
    FROM tenant_memberships
    WHERE user_open_id = ${user.openId}
      AND status = 'active'
    ORDER BY created_at DESC
    LIMIT 2
  `);

  if (result.rows.length !== 1) return unscopedUser;
  const row = result.rows[0] as { tenant_id?: unknown; tenant_role?: unknown };
  const tenantId = typeof row.tenant_id === "string" ? row.tenant_id.trim() : "";
  const tenantRole = typeof row.tenant_role === "string" ? row.tenant_role.trim() : "member";

  if (!tenantId) return unscopedUser;
  return Object.assign({}, unscopedUser, { tenantId, tenantRole });
}

