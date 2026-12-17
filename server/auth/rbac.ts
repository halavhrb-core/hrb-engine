import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "./auditRecorder";
import type { NextFunction, Request, Response } from "express";
import { rolePermissions } from "../../drizzle/schema";
import { getDb } from "../db";
import { verifyAccessToken } from "./sessions";
import { isPlatformOwnerIdentity } from "./platformOwner";
import { isPlatformOwnerRoute } from "../../shared/platform-owner-routes";
import { resolveActiveTenantAuthorization } from "../_core/tenantMembership";
import { resolveTenantAuthorizationRole } from "./tenantAdminRole";

export const RBAC_MODULES = [
  "dashboard", "fleet", "tracking", "locations", "manufacturing",
  "agriculture", "retail", "inventory", "purchasing", "monitoring", "accounting",
  "projects", "hr", "documents", "crm", "warehouse", "analytics", "ai_services",
  "ai_services_prepare", "ai_services_execute", "ai_services_approve",
  "alerts", "integrations", "notifications", "reports", "settings", "admin",
] as const;

const RBAC_MODULE_SET = new Set<string>(RBAC_MODULES);

/** Route permissions remain independent from tenant package activation. */
const ROUTE_MODULE_MAP: Record<string, string> = {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/subscriber": "dashboard",
  "/automation-center": "dashboard",
  "/onboarding": "settings",
  "/activation": "settings",
  "/compliance/credentials": "settings",
  "/setup/template": "settings",
  "/onboarding/data": "settings",
  "/owner/connect-source": "settings",
  "/owner/operational-events": "settings",
  "/owner/connector-catalog": "settings",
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
  "/retail/operations": "retail",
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
  "/warehouse/purchase-orders": "purchasing",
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
  "/admin/smart-capture-readiness": "admin",
  "/hub": "dashboard",
  "/modules": "dashboard",
  "/workspace": "dashboard",
  "/smart-capture": "dashboard",
  "/advisor": "dashboard",
  "/support": "dashboard",
  "/tasks": "dashboard",
  "/command": "admin",
  "/live": "fleet",
  "/reports/center": "reports",
  "/privacy": "dashboard",
  "/settings/activity-log": "settings",
  "/settings/ai-providers": "settings",
  "/settings/api-keys": "settings",
  "/settings/microsoft-oauth": "settings",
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
  "/admin/activity-log": "admin",
  "/admin/capability-matrix": "admin",
  "/admin/context-map": "admin",
  "/admin/schema-registry": "admin",
  "/inventory/spare-parts-dispatch": "inventory",
  "/insurance": "fleet",
  "/logistics/shipments-list": "fleet",
  "/logistics/trips-list": "fleet",
  "/logistics/fleet-list": "fleet",
  "/logistics/customers-list": "fleet",
  "/logistics/linked-transactions": "fleet",
  "/sectors/ai": "ai_services",
  "/driver": "fleet",
};

function normalizeRoute(route: string): string {
  const withoutQuery = route.split("?", 1)[0]?.split("#", 1)[0] || "/";
  if (withoutQuery === "/") return "/";
  return `/${withoutQuery.split("/").filter(Boolean).join("/")}`;
}

export function normalizePermissions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const requested = value.filter(
    (permission): permission is string => typeof permission === "string",
  );
  const expanded = requested.includes("*") ? [...RBAC_MODULES] : requested;
  return Array.from(new Set(expanded)).filter(permission => RBAC_MODULE_SET.has(permission));
}

export function getModuleForRoute(route: string): string {
  const normalized = normalizeRoute(route);
  if (normalized.startsWith("/sectors/ai/")) return "ai_services";
  if (normalized === "/sectors/ai") return "ai_services";
  const match = Object.keys(ROUTE_MODULE_MAP)
    .sort((a, b) => b.length - a.length)
    .find(candidate => normalized === candidate || (candidate !== "/" && normalized.startsWith(`${candidate}/`)));
  return match ? ROUTE_MODULE_MAP[match] : "unknown";
}

export async function getUserPermissions(role: string, tenantId: string = "default"): Promise<string[]> {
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
    (permission): permission is string => typeof permission === "string" && RBAC_MODULE_SET.has(permission),
  );
}

export function hasPermission(permissions: readonly string[], module: string): boolean {
  return RBAC_MODULE_SET.has(module) && permissions.includes(module);
}

export function hasAnyPermission(
  permissions: readonly string[],
  requiredPermissions: readonly string[],
): boolean {
  return requiredPermissions.length === 0
    || requiredPermissions.some(permission => hasPermission(permissions, permission));
}

export async function resolveCurrentTenantPermissions(identity: {
  userId: number;
  role: string;
  tenantId: string;
}): Promise<{ authorizationRole: string; permissions: string[] } | null> {
  const isPlatformOwner = isPlatformOwnerIdentity({
    id: identity.userId,
    role: identity.role,
  });
  if (isPlatformOwner && identity.tenantId === "platform") {
    return {
      authorizationRole: "admin",
      permissions: await getUserPermissions("admin", "platform"),
    };
  }

  const membership = await resolveActiveTenantAuthorization(
    identity.userId,
    identity.tenantId,
  );
  if (!membership) return null;

  const authorizationRole = resolveTenantAuthorizationRole(
    identity.role,
    membership.tenantRole,
  );
  if (!authorizationRole) return null;
  return {
    authorizationRole,
    permissions: await getUserPermissions(
      authorizationRole,
      membership.tenantId,
    ),
  };
}

export async function checkRouteAccess(
  role: string,
  route: string,
  tenantId: string = "default",
  userId?: number,
): Promise<boolean> {
  const module = getModuleForRoute(route);
  if (module === "unknown") return false;

  const isPlatformOwner = isPlatformOwnerIdentity({ id: Number(userId), role });

  if (isPlatformOwner) {
    return isPlatformOwnerRoute(route);
  }

  if (isPlatformOwnerRoute(route)) return false;

  if (!Number.isSafeInteger(userId)) return false;
  const authorization = await resolveCurrentTenantPermissions({
    userId: Number(userId),
    role,
    tenantId,
  });
  return Boolean(
    authorization && hasPermission(authorization.permissions, module),
  );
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

    const authorization = await resolveCurrentTenantPermissions(payload);
    const permissions = authorization?.permissions ?? [];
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

    const authorization = await resolveCurrentTenantPermissions(payload);
    if (!authorization || !roles.includes(authorization.authorizationRole)) {
      await auditDeniedAccess(req, payload, {
        requiredRoles: roles,
        actualRole: authorization?.authorizationRole ?? "unresolved",
      });
      return res.status(403).json({
        error: "هذا الإجراء يتطلب صلاحية أعلى",
        code: "ROLE_FORBIDDEN",
        requiredRoles: roles,
        yourRole: authorization?.authorizationRole ?? "unresolved",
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
    const authorization = await resolveCurrentTenantPermissions(payload);
    const permissions = authorization?.permissions ?? [];

    if (!hasPermission(permissions, module)) {
      await auditDeniedAccess(req, payload, { module });
      return res.status(403).json({ error: "ليس لديك صلاحية الوصول", code: "FORBIDDEN", module });
    }

    (req as Request & { authUser?: typeof payload }).authUser = payload;
    (req as Request & { permissions?: string[] }).permissions = permissions;
    next();
  };
}

