import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import { tenants } from "../../drizzle/schema";
import {
  isModuleEnabled,
  resolveEnabledModules,
  type ModuleCode,
} from "../../shared/enterprise-modules";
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
 * UI route guards are only a usability layer; this function is the data-access
 * boundary, and it fails closed.
 *
 * Two defects were fixed here.
 *
 * 1. A `if (!db)` branch returned
 *      { tenantId: 1, enabledModules: ALL_MODULES, permissions: ["*"] }
 *    with the comment "Demo mode: grant full access when no DB is available".
 *    getDb() returns null whenever DATABASE_URL is unset or the connection
 *    fails, so a database outage — or an exhausted connection pool — flipped the
 *    platform from closed to fully open, in the one function whose own docstring
 *    calls it the data-access boundary. Every other gate in this codebase fails
 *    closed; this one failed open. A missing database is now
 *    SERVICE_UNAVAILABLE.
 *
 * 2. The tenant lookup selected tenants.code, tenants.settings and
 *    tenants.status. The deployed table has only id, name, plan, is_active,
 *    created_at, updated_at, so all three columns were absent and the query
 *    could never succeed against the real database — meaning the *only*
 *    reachable path through this function was the grant-everything branch. The
 *    lookup now reads the columns that exist: `plan` carries the package and
 *    `is_active` carries activation.
 *
 * Tenant identifiers are strings here (`burq-ghaith`), matching tenants.id and
 * the tenant_id column on every scoped table. The numeric resolveTenantId in
 * routers/_helpers.ts belongs to the unapplied MySQL generation; see
 * release-evidence/TENANT_ID_TYPE_CONFLICT.md.
 */
export async function assertEnterpriseAccess(
  user: User,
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
      plan: tenants.plan,
      isActive: tenants.isActive,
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

  const enabledModules = resolveEnabledModules(
    { modules: modulesForPlan(tenant.plan) },
    tenant.id,
  );

  if (!isModuleEnabled(enabledModules, moduleCode)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "هذه الحزمة غير مفعلة للمؤسسة الحالية",
    });
  }

  const permissions = await getUserPermissions(user.role, tenantId);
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

/**
 * Maps a subscription plan to the modules it activates.
 *
 * Package membership is a commercial decision, so it is declared here rather
 * than inferred, and an unknown plan grants nothing instead of everything. Both
 * deployed tenants currently hold plan "full_platform".
 */
function modulesForPlan(plan: string | null): ModuleCode[] {
  switch ((plan ?? "").trim().toLowerCase()) {
    case "full_platform":
      return [
        "dashboard",
        "logistics",
        "inventory",
        "accounting",
        "hr",
        "crm",
        "purchasing",
        "reports",
        "analytics",
        "settings",
        "monitoring",
        "integrations",
        "alerts",
        "retail",
      ];
    case "logistics":
      return ["dashboard", "logistics", "monitoring", "reports", "settings"];
    case "starter":
      return ["dashboard", "settings"];
    default:
      return [];
  }
}
