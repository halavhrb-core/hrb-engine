import { sql } from "drizzle-orm";
import type { AuthenticatedTenantUser } from "./tenantMembership";
import { resolveTenantId } from "./tenant";
import { apps, type AppScope } from "../../shared/app-scopes.mjs";

// Server-only query fragment, never a public procedure. Pass a fixed direction
// from a reviewed projection and the admitted session. This checks subscription
// rights only, so the caller must still enforce module RBAC and purpose consent.
// Join the projection on tenant_id in this statement. Never cache the grant.
export function integrationGrant(
  source: AppScope, target: AppScope, user: AuthenticatedTenantUser,
) {
  if (typeof source !== "string" || typeof target !== "string" || source === target ||
    !Object.hasOwn(apps, source) || !Object.hasOwn(apps, target)) {
    throw new TypeError("Invalid integration direction");
  }
  const tenantId = resolveTenantId(user);
  if (typeof user.openId !== "string" || !user.openId.trim()) {
    throw new TypeError("Missing integration identity");
  }
  const flag = `integration.${source}.${target}`;
  return sql`
    SELECT s.tenant_id, a.voice_enabled
    FROM tenant_subscriptions s
    JOIN tenant_memberships tm ON tm.tenant_id = s.tenant_id
      AND tm.user_open_id = ${user.openId} AND tm.status = 'active'
    JOIN legal_data_admissions a ON a.tenant_id = s.tenant_id
      AND a.status = 'APPROVED' AND a.revoked_at IS NULL
    JOIN tenant_services outbound ON outbound.tenant_id = s.tenant_id
      AND outbound.service_key = ${flag + ".export"} AND outbound.status = 'ENABLED'
    JOIN tenant_services inbound ON inbound.tenant_id = s.tenant_id
      AND inbound.service_key = ${flag + ".import"} AND inbound.status = 'ENABLED'
    WHERE s.tenant_id = ${tenantId} AND s.suspended_at IS NULL
      AND (s.status = 'ACTIVE' OR (s.status = 'TRIAL' AND s.trial_end > NOW()
        AND (s.trial_start IS NULL OR s.trial_start <= NOW())))
  `;
}
