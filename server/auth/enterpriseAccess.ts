import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import { tenants } from "../../drizzle/schema";
import {
  isModuleEnabled,
  resolveEnabledModules,
  type ModuleCode,
  MODULE_CODES,
} from "../../shared/enterprise-modules";
import { getDb } from "../db";
import { resolveTenantId } from "../routers/_helpers";
import { getUserPermissions, hasAnyPermission } from "./rbac";

export interface EnterpriseAccessContext {
  tenantId: number;
  enabledModules: ModuleCode[];
  permissions: string[];
}

const ALL_MODULES = [...MODULE_CODES] as ModuleCode[];

/**
 * Enforces tenant package activation and RBAC at the tRPC procedure boundary.
 * UI route guards are only a usability layer; this function is the data-access boundary.
 */
export async function assertEnterpriseAccess(
  user: User,
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
): Promise<EnterpriseAccessContext> {
  const db = await getDb();
  if (!db) {
    // Demo mode: grant full access when no DB is available (preview/development)
    return {
      tenantId: 1,
      enabledModules: ALL_MODULES,
      permissions: ["*"],
    };
  }

  const tenantId = resolveTenantId(user);
  const tenantRows = await db
    .select({ code: tenants.code, settings: tenants.settings, status: tenants.status })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const tenant = tenantRows[0];

  if (!tenant || tenant.status !== "active") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "المؤسسة المرتبطة بالجلسة غير متاحة أو غير نشطة",
    });
  }

  const enabledModules = resolveEnabledModules(tenant.settings, tenant.code);
  if (!isModuleEnabled(enabledModules, moduleCode)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "هذه الحزمة غير مفعلة للمؤسسة الحالية",
    });
  }

  const permissions = await getUserPermissions(user.role, user.tenantId || "default");
  const required = typeof requiredPermissions === "string"
    ? [requiredPermissions]
    : [...requiredPermissions];
  const allowed = hasAnyPermission(permissions, required);

  if (!allowed) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "لا يملك الحساب الصلاحية المطلوبة لهذه العملية",
    });
  }

  return { tenantId, enabledModules, permissions };
}
