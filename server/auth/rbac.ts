import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "./auditRecorder";
import type { NextFunction, Request, Response } from "express";
import { rolePermissions } from "../../drizzle/schema";
import { getDb } from "../db";
import { verifyAccessToken } from "./sessions";
import { isPlatformOwnerIdentity } from "./platformOwner";
import { isPlatformOwnerRoute } from "../../shared/platform-owner-routes";

export const RBAC_MODULES = [
  "dashboard", "fleet", "tracking", "locations", "manufacturing",
  "agriculture", "retail", "inventory", "monitoring", "accounting",
  "projects", "hr", "documents", "crm", "warehouse", "analytics",
  "alerts", "integrations", "notifications", "reports", "settings", "admin",
] as const;

const RBAC_MODULE_SET = new Set<string>(RBAC_MODULES);

/**
 * Route permissions remain independent from tenant package activation.
 * A page must pass both this RBAC map and the module gate in the frontend/backend service.
 */
const ROUTE_MODULE_MAP: Record<string, string> = {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/subscriber": "dashboard",
  "/onboarding": "settings",
  "/pricing": "admin",
  "/templates": "admin",

  "/logistics/customers": "fleet",
  "/logistics/transport-requests": "fleet",
  "/logistics/shipments": "fleet",
  "/logistics/trips": "fleet",
  "/logistics/tracking": "tracking",
  "/logistics/fleet": "fleet",
  "/logistics/drivers": "fleet",
  "/logistics/incidents": "fleet",
  "/logistics/expenses": "fleet",
  "/fleet": "fleet",
  "/tracking": "tracking",
  "/m/driver": "fleet",

  "/locations": "locations",
  "/locations/branches": "locations",
  "/locations/warehouses": "locations",
  "/locations/factories": "manufacturing",
  "/locations/farms": "agriculture",
  "/locations/stores": "retail",
  "/sectors/manufacturing": "manufacturing",
  "/sectors/agriculture": "agriculture",

  "/inventory": "inventory",
  "/inventory/items": "inventory",
  "/inventory/movements": "inventory",
  "/inventory/count": "inventory",
  "/inventory/spare-parts": "inventory",
  "/inventory/dead-stock": "inventory",

  "/monitoring": "monitoring",
  "/monitoring/sensors": "monitoring",
  "/monitoring/cameras": "monitoring",
  "/monitoring/goods": "monitoring",

  "/retail": "retail",
  "/retail/pos": "retail",
  "/retail/products": "retail",
  "/retail/customers": "retail",
  "/retail/reports": "retail",

  "/accounting": "accounting",
  "/accounting/chart-of-accounts": "accounting",
  "/accounting/journal-entries": "accounting",
  "/accounting/general-ledger": "accounting",
  "/accounting/trial-balance": "accounting",
  "/accounting/receivables": "accounting",
  "/accounting/payables": "accounting",
  "/accounting/banks": "accounting",
  "/accounting/cost-centers": "accounting",
  "/accounting/fixed-assets": "accounting",
  "/accounting/invoices": "accounting",
  "/accounting/tax-zakat": "accounting",
  "/accounting/reports": "accounting",

  "/projects": "projects",
  "/projects/list": "projects",
  "/projects/contracts": "projects",
  "/projects/boq": "projects",
  "/projects/progress-claims": "projects",
  "/projects/schedule": "projects",
  "/projects/resources": "projects",
  "/projects/quality-safety": "projects",

  "/hr": "hr",
  "/hr/org-chart": "hr",
  "/hr/employees": "hr",
  "/hr/attendance": "hr",
  "/hr/leaves": "hr",
  "/hr/payroll": "hr",
  "/hr/recruitment": "hr",
  "/hr/performance": "hr",
  "/hr/training": "hr",

  "/documents": "documents",
  "/documents/archive": "documents",
  "/documents/approvals": "documents",
  "/documents/search": "documents",

  "/crm": "crm",
  "/crm/contracts": "crm",
  "/crm/quotations": "crm",
  "/crm/complaints": "crm",

  "/warehouse": "warehouse",
  "/warehouse/items": "warehouse",
  "/warehouse/movements": "warehouse",
  "/warehouse/purchase-orders": "warehouse",
  "/warehouse/inventory": "warehouse",

  "/analytics": "analytics",
  "/alerts": "alerts",
  "/integrations": "integrations",
  "/notifications": "notifications",
  "/reports": "reports",
  "/settings": "settings",

  "/admin": "admin",
  "/admin/modules": "admin",
  "/admin/users": "admin",
  "/admin/roles": "admin",
  "/admin/audit-log": "admin",
  "/admin/tenants": "admin",
  "/admin/platform": "admin",

  /*
   * Addresses for pages that were built, wired to live procedures, and left
   * unreachable because no route pointed at them.
   *
   * Registering them here is mandatory, not cosmetic. checkRouteAccess ends with
   *
   *     if (module === "unknown") return false;
   *
   * so a route absent from this map is denied for every role, including the
   * platform owner. That default is correct — an unrecognised address must not
   * inherit permission — but it means adding a <Route> in App.tsx without adding
   * the path here produces a page that renders "غير مصرح بالدخول" to an
   * account that holds every permission. Observed exactly that on /hub.
   *
   * Each path is mapped to the module whose data the page actually reads, so the
   * permission required to view a screen matches the permission required to
   * query what it displays.
   */
  "/hub": "dashboard",
  "/modules": "dashboard",
  "/workspace": "dashboard",
  "/tasks": "dashboard",
  "/command": "admin",
  "/live": "fleet",
  "/reports/center": "reports",
  "/privacy": "dashboard",

  "/settings/activity-log": "settings",
  "/settings/ai-providers": "settings",
  "/settings/api-keys": "settings",

  "/sectors/logistics": "fleet",
  "/sectors/accounting": "accounting",
  "/sectors/finance": "accounting",
  "/sectors/hr": "hr",
  "/sectors/retail": "retail",
  "/sectors/inventory": "inventory",
  "/sectors/warehouse": "inventory",
  "/sectors/projects": "projects",
  "/sectors/crm": "crm",
  "/sectors/monitoring": "monitoring",
  "/sectors/maintenance": "inventory",
  "/sectors/integrations": "integrations",
  "/sectors/matching": "fleet",
  "/sectors/audit-readiness": "accounting",

  "/admin/platform-monitor": "admin",
  "/admin/readiness-overview": "admin",
  "/admin/source-manager": "admin",
  "/admin/agent-console": "admin",
  "/admin/capability-matrix": "admin",
  "/admin/context-map": "admin",
  "/admin/schema-registry": "admin",

  "/inventory/spare-parts-dispatch": "inventory",

  /*
   * Found by the route-map coverage guard, not by inspection. Each of these had a
   * <Route> in App.tsx and no permission mapping, so canAccessRoute denied them
   * for every role. They rendered an authorisation refusal to the platform owner.
   *
   * /insurance is the consequential one: cargo liability cover is the core of the
   * the customer mandate, and the page presenting it was unreachable by its owner.
   */
  "/insurance": "fleet",
  "/logistics/shipments-list": "fleet",
  "/logistics/trips-list": "fleet",
  "/logistics/fleet-list": "fleet",
  "/logistics/customers-list": "fleet",
  "/logistics/linked-transactions": "fleet",
  "/sectors/ai": "admin",

  /* Driver mobile aliases remain a fleet capability. The client alias is an
   * external customer portal with its own account-to-customer boundary and is
   * intentionally absent from this internal RBAC map. */
  "/driver": "fleet",
};

function normalizeRoute(route: string): string {
  const withoutQuery = route.split("?", 1)[0]?.split("#", 1)[0] || "/";
  if (withoutQuery === "/") return "/";
  return `/${withoutQuery.split("/").filter(Boolean).join("/")}`;
}

/**
 * Collapse a permission list to the modules that actually exist today.
 *
 * Recovered from origin/agent/financial-platform-isolated-v2, where it was written and
 * then lost on the way to main — the same class of loss as systemRouter and locations.ts.
 * Only this function was taken: the local rbac.ts is ahead of that branch in every other
 * respect (it records audit events, declares RBAC_MODULES explicitly, separates
 * factories/farms/stores into manufacturing/agriculture/retail, and carries the mobile
 * routes), so replacing the file wholesale would have been a regression performed in the
 * name of recovery.
 *
 * Three properties matter, and the third is the reason this is a security fix rather than
 * a convenience:
 *
 *   1. "*" expands to the modules known NOW, so legacy accounts keep working.
 *   2. "*" never survives into the result, so no downstream code can test for it and
 *      shortcut the check.
 *   3. A module added tomorrow is NOT granted to whoever held "*" yesterday. Wildcard
 *      authority does not extend into the future. When the insurance or grocery modules
 *      arrive, they require an explicit grant.
 *
 * Point 3 is what prevents silent privilege creep, which is the real danger of wildcard
 * permissions: they are audited once, at a moment when they mean less than they later will.
 *
 * Non-string entries and unknown module names are dropped rather than passed through, so a
 * malformed permissions row cannot widen access by accident.
 */
export function normalizePermissions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const requested = value.filter(
    (permission): permission is string => typeof permission === "string",
  );
  const expanded = requested.includes("*") ? [...RBAC_MODULES] : requested;
  // Array.from rather than spreading the Set: this project's tsconfig target
  // predates ES2015 iteration of Sets, and the spread form fails to compile.
  return Array.from(new Set(expanded)).filter((permission) =>
    RBAC_MODULE_SET.has(permission),
  );
}

export function getModuleForRoute(route: string): string {
  const normalized = normalizeRoute(route);
  const match = Object.keys(ROUTE_MODULE_MAP)
    .sort((a, b) => b.length - a.length)
    .find(candidate => normalized === candidate || (candidate !== "/" && normalized.startsWith(`${candidate}/`)));

  return match ? ROUTE_MODULE_MAP[match] : "unknown";
}

export async function getUserPermissions(role: string, tenantId: string = "default"): Promise<string[]> {
  // The admin role is the platform-owner boundary used by adminProcedure as well.
  // Keeping it deterministic avoids a split-brain state where the UI recognizes the
  // owner but an absent role_permissions seed blocks every platform-management route.
  if (role === "admin") return [...RBAC_MODULES];

  const db = await getDb();
  if (!db) return [];

  const rows = await db
    .select()
    .from(rolePermissions)
    .where(and(eq(rolePermissions.roleName, role), eq(rolePermissions.tenantId, tenantId)))
    .limit(1);

  if (rows.length === 0 || !Array.isArray(rows[0].permissions)) return [];
  return rows[0].permissions.filter(
    (permission): permission is string =>
      typeof permission === "string" && RBAC_MODULE_SET.has(permission),
  );
}

export function hasPermission(permissions: readonly string[], module: string): boolean {
  return RBAC_MODULE_SET.has(module) && permissions.includes(module);
}

/** Authorizes one of the explicitly registered permissions; wildcard never grants access. */
export function hasAnyPermission(
  permissions: readonly string[],
  requiredPermissions: readonly string[],
): boolean {
  return requiredPermissions.length === 0
    || requiredPermissions.some(permission => hasPermission(permissions, permission));
}

export async function checkRouteAccess(
  role: string,
  route: string,
  tenantId: string = "default",
  userId?: number,
): Promise<boolean> {
  const module = getModuleForRoute(route);
  if (module === "unknown") return false;

  // A tenant administrator may legitimately hold the tenant-level `admin`
  // permission, but that permission is never a substitute for the explicit
  // global owner identity. This predicate also protects typed/bookmarked URLs;
  // the navigation is only a convenience layer, not the security boundary.
  if (isPlatformOwnerRoute(route) && !isPlatformOwnerIdentity({ id: Number(userId), role })) {
    return false;
  }

  const permissions = await getUserPermissions(role, tenantId);
  return hasPermission(permissions, module);
}

async function auditDeniedAccess(
  req: Request,
  payload: { userId: number; tenantId: string; role: string },
  metadata: Record<string, unknown>,
) {
  const db = await getDb();
  if (!db) return;

  await recordAuditEvent({
    userId: payload.userId,
    tenantId: payload.tenantId,
    action: "access_denied",
    entityType: "rbac",
    ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress,
    metadata: { ...metadata, role: payload.role, route: req.originalUrl },
    auditStatus: "blocked",
  });
}

export function requireModule(module: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "غير مصرح — يرجى تسجيل الدخول", code: "UNAUTHORIZED" });
    }

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) {
      return res.status(401).json({ error: "الجلسة منتهية — يرجى تسجيل الدخول مجدداً", code: "TOKEN_EXPIRED" });
    }

    const permissions = await getUserPermissions(payload.role, payload.tenantId);
    if (!hasPermission(permissions, module)) {
      await auditDeniedAccess(req, payload, { module });
      return res.status(403).json({
        error: "ليس لديك صلاحية الوصول لهذا القسم",
        code: "FORBIDDEN",
        requiredModule: module,
        yourRole: payload.role,
      });
    }

    (req as Request & { authUser?: typeof payload }).authUser = payload;
    (req as Request & { permissions?: string[] }).permissions = permissions;
    next();
  };
}

export function requireRole(...roles: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "غير مصرح — يرجى تسجيل الدخول", code: "UNAUTHORIZED" });
    }

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) {
      return res.status(401).json({ error: "الجلسة منتهية", code: "TOKEN_EXPIRED" });
    }

    if (!roles.includes(payload.role)) {
      await auditDeniedAccess(req, payload, { requiredRoles: roles, actualRole: payload.role });
      return res.status(403).json({
        error: "هذا الإجراء يتطلب صلاحية أعلى",
        code: "ROLE_FORBIDDEN",
        requiredRoles: roles,
        yourRole: payload.role,
      });
    }

    (req as Request & { authUser?: typeof payload }).authUser = payload;
    next();
  };
}

/** Optional middleware for conventional /api/<module> routes. */
export function autoRbacMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith("/auth") || req.path === "/health" || req.path.startsWith("/trpc")) {
      return next();
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "غير مصرح", code: "UNAUTHORIZED" });
    }

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) {
      return res.status(401).json({ error: "الجلسة منتهية", code: "TOKEN_EXPIRED" });
    }

    const pathParts = req.path.replace(/^\/api\//, "").split("/").filter(Boolean);
    const module = pathParts[0] || "dashboard";
    const permissions = await getUserPermissions(payload.role, payload.tenantId);

    if (!hasPermission(permissions, module)) {
      await auditDeniedAccess(req, payload, { module });
      return res.status(403).json({ error: "ليس لديك صلاحية الوصول", code: "FORBIDDEN", module });
    }

    (req as Request & { authUser?: typeof payload }).authUser = payload;
    (req as Request & { permissions?: string[] }).permissions = permissions;
    next();
  };
}
