import { createHmac } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { AppScope } from "../../shared/app-scopes.mjs";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { specialistScope } from "../_core/appScope";
import { ENV } from "../_core/env";
import { assertLegalDataAdmission } from "../_core/legalDataAdmission";
import { resolveTenantId } from "../_core/tenant";
import type { AuthenticatedTenantUser } from "../_core/tenantMembership";
import { router, tenantProcedure } from "../_core/trpc";
import { requireDb } from "./_helpers";

type Specialist = Exclude<AppScope, "business">;

// Bind in-memory drafts to this app, tenant and account. This value grants
// nothing and cannot be used instead of the engine's authenticated cookie.
export function scopeBinding(
  scope: Specialist,
  user: Pick<AuthenticatedTenantUser, "id" | "openId">,
  tenantId: string,
): string {
  if (!ENV.cookieSecret || ENV.cookieSecret.trim().length < 32) throw new TRPCError({ code: "SERVICE_UNAVAILABLE" });
  return createHmac("sha256", ENV.cookieSecret)
    .update(JSON.stringify(["hrb-scope-binding-v1", scope, tenantId, user.id, user.openId]))
    .digest("hex");
}

// Office uses its existing CRM permission. Voice has no separate RBAC module:
// it uses the existing admission and tenant voice gates. This session check
// never replaces the per-operation consent and integration checks.
const packages = {
  farm: ["agriculture", "agriculture"],
  ledger: ["accounting", "accounting"],
  office: ["office_services", "crm"],
  house: ["monitoring", "monitoring"],
} as const;

export async function hasScopeAccess(
  scope: Specialist, user: AuthenticatedTenantUser, tenantId: string,
): Promise<boolean> {
  if (user.tenantId !== tenantId || !user.tenantRole?.trim() || user.status !== "active" ||
      !user.openId?.trim() || !Number.isSafeInteger(user.id) || user.id <= 0) return false;

  try {
    if (resolveTenantId(user) !== tenantId) return false;
    if (scope === "sawti") {
      await assertLegalDataAdmission(tenantId);
    } else {
      if (!Object.hasOwn(packages, scope)) return false;
      const [module, permission] = packages[scope];
      const access = await assertEnterpriseAccess(user, module, permission);
      if (access.tenantId !== tenantId) return false;
    }
  } catch (error) {
    if (error instanceof TRPCError &&
        (error.code === "FORBIDDEN" || error.code === "PRECONDITION_FAILED")) return false;
    throw error;
  }

  // Do not accept users.tenant_id on its own. Recheck membership and role
  // against the same account in the subscription snapshot, including admins.
  const db = await requireDb();
  const { rows } = await db.execute(sql`
    SELECT 1 AS granted FROM tenant_subscriptions s
    JOIN tenants t ON t.id = s.tenant_id AND t.is_active = TRUE
    JOIN tenant_memberships m ON m.tenant_id = s.tenant_id
      AND m.user_open_id = ${user.openId} AND m.status = 'active'
      AND m.tenant_role = ${user.tenantRole}
    JOIN users u ON u.openid = m.user_open_id AND u.id = ${user.id}
      AND u.status = 'active' AND u.role = ${user.role}
      AND (u.tenant_id = m.tenant_id OR u.tenant_id = 'default')
    WHERE s.tenant_id = ${tenantId} AND s.suspended_at IS NULL
      AND (s.status = 'ACTIVE' OR (s.status = 'TRIAL' AND s.trial_end > NOW()
        AND (s.trial_start IS NULL OR s.trial_start <= NOW())))
      ${scope === "sawti" ? sql`AND EXISTS (
        SELECT 1 FROM legal_data_admissions a WHERE a.tenant_id = s.tenant_id
          AND a.status = 'APPROVED' AND a.revoked_at IS NULL AND a.voice_enabled = TRUE
      )` : sql``}
  `);
  return rows.length === 1 && rows[0].granted === 1;
}

export const scopeSessionRouter = router({
  current: tenantProcedure.input(z.void()).query(async ({ ctx }) => {
    ctx.res.setHeader("Cache-Control", "private, no-store");
    const scope = specialistScope(ctx.req);
    if (!scope) throw new TRPCError({ code: "FORBIDDEN" });
    const allowed = await hasScopeAccess(scope, ctx.user, ctx.tenantId);
    return {
      scope,
      signedIn: true as const,
      allowed,
      binding: allowed ? scopeBinding(scope, ctx.user, ctx.tenantId) : null,
    };
  }),
});
