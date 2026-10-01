import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import type { AuthenticatedTenantUser } from "../_core/tenantMembership";
import { tenants } from "../../drizzle/schema";
import {
  isModuleEnabled,
  resolveEnabledModules,
  type ModuleCode,
} from "../../shared/enterprise-modules";
import { tenantActivity } from "./tenantActivity";
import { getDb } from "../db";
import { resolveTenantId } from "../_core/tenant";
import { getUserPermissions, hasAnyPermission } from "./rbac";

export interface EnterpriseAccessContext {
  tenantId: string;
  enabledModules: ModuleCode[];
  permissions: string[];
}

/**
 * Enforces tenant package activation and RBAC at the tRPC procedure boundary.
 *
 * Module activation is resolved by the same shared function used by
 * `modules.current` and the client RouteGuard. Keeping a second plan-to-module
 * table here previously created split-brain behaviour: a page could be visible
 * in the UI but every API call behind it could still be rejected.
 */
export async function assertEnterpriseAccess(
  user: AuthenticatedTenantUser | User,
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
): Promise<EnterpriseAccessContext> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متاحة، ولا يمكن التحقق من صلاحيات المؤسسة",
    });
  }

  const tenantId = resolveTenantId(user);
  const tenantRows = await db
    .select({
      id: tenants.id,
      isActive: tenants.isActive,
      settings: tenants.settings,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  const tenant = tenantRows[0];
  if (!tenant || !tenant.isActive) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "المؤسسة المرتبطة بالجلسة غير متاحة أو غير نشطة",
    });
  }

  const { enabledModules } = await tenantActivity(db, tenant.id, resolveEnabledModules(tenant.settings, tenant.id));
  if (!isModuleEnabled(enabledModules, moduleCode)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "هذه الحزمة غير مفعلة للمؤسسة الحالية",
    });
  }

  // The base `admin` role remains administrative. Delegated users receive their
  // effective role only from an active server-side tenant membership; no role is
  // ever read from the browser request.
  const tenantMember = user as AuthenticatedTenantUser;
  const effectiveRole = user.role === "admin" ? "admin" : tenantMember.tenantRole || user.role;
  const permissions = await getUserPermissions(effectiveRole, tenantId);
  const required = typeof requiredPermissions === "string"
    ? [requiredPermissions]
    : [...requiredPermissions];

  if (!hasAnyPermission(permissions, required)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "لا يملك الحساب الصلاحية المطلوبة لهذه العملية",
    });
  }

  return { tenantId, enabledModules, permissions };
}
