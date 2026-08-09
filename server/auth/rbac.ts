import { eq, and } from "drizzle-orm";
import { Request, Response, NextFunction } from "express";
import { getDb } from "../db";
import { rolePermissions, auditLogs } from "../../drizzle/schema";
import { verifyAccessToken } from "./sessions";

/**
 * RBAC Permission Matrix:
 * - admin: "*" (full access — مدير مفوض شامل)
 * - operations_manager: dashboard, fleet, tracking, inventory, monitoring, analytics, alerts, integrations, warehouse, notifications, reports, settings (مدير تشغيلي)
 * - readonly_manager: dashboard, fleet, tracking, inventory, monitoring (5 شاشات رجعية فقط)
 * - user: basic access only
 */

// Route-to-module mapping
const ROUTE_MODULE_MAP: Record<string, string> = {
  "/": "dashboard",
  "/dashboard": "dashboard",
  "/subscriber": "dashboard",
  "/fleet": "fleet",
  "/fleet/vehicles": "fleet",
  "/fleet/drivers": "fleet",
  "/fleet/maintenance": "fleet",
  "/fleet/fuel": "fleet",
  "/fleet/trips": "fleet",
  "/locations": "fleet",
  "/locations/branches": "fleet",
  "/locations/stores": "fleet",
  "/tracking": "tracking",
  "/logistics/customers": "fleet",
  "/logistics/transport-requests": "fleet",
  "/logistics/shipments": "fleet",
  "/logistics/trips": "fleet",
  "/logistics/tracking": "tracking",
  "/logistics/fleet": "fleet",
  "/logistics/drivers": "fleet",
  "/logistics/incidents": "fleet",
  "/logistics/expenses": "fleet",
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
  "/analytics": "analytics",
  "/alerts": "alerts",
  "/integrations": "integrations",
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
  "/admin": "admin",
  "/admin/users": "admin",
  "/admin/roles": "admin",
  "/admin/audit-log": "admin",
  "/admin/tenants": "admin",
  "/admin/platform": "admin",
  "/notifications": "notifications",
  "/reports": "reports",
  "/settings": "settings",
};

export const RBAC_MODULES = Object.freeze(
  [...new Set(Object.values(ROUTE_MODULE_MAP))].sort(),
);

export function normalizePermissions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const requested = value.filter((permission): permission is string => typeof permission === "string");
  const expanded = requested.includes("*") ? [...RBAC_MODULES] : requested;

  return [...new Set(expanded)].filter(permission => RBAC_MODULES.includes(permission));
}

export function getModuleForRoute(route: string): string {
  if (ROUTE_MODULE_MAP[route]) return ROUTE_MODULE_MAP[route];
  // Try prefix matching for nested routes
  const segments = route.split("/").filter(Boolean);
  if (segments.length >= 2) {
    const prefix = "/" + segments[0] + "/" + segments[1];
    if (ROUTE_MODULE_MAP[prefix]) return ROUTE_MODULE_MAP[prefix];
  }
  if (segments.length >= 1) {
    const prefix = "/" + segments[0];
    if (ROUTE_MODULE_MAP[prefix]) return ROUTE_MODULE_MAP[prefix];
  }
  return "unknown";
}

export async function getUserPermissions(role: string, tenantId: string = "default"): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];

  const rows = await db
    .select()
    .from(rolePermissions)
    .where(and(eq(rolePermissions.roleName, role), eq(rolePermissions.tenantId, tenantId)))
    .limit(1);

  if (rows.length === 0) return [];
  return normalizePermissions(rows[0].permissions);
}

export function hasPermission(permissions: readonly string[], module: string): boolean {
  return RBAC_MODULES.includes(module) && permissions.includes(module);
}

export async function checkRouteAccess(role: string, route: string, tenantId: string = "default"): Promise<boolean> {
  const module = getModuleForRoute(route);
  if (module === "unknown") return false;

  const permissions = await getUserPermissions(role, tenantId);
  return hasPermission(permissions, module);
}

/**
 * Express middleware that enforces RBAC.
 * Usage: app.use("/api/feature", requireModule("feature_module"), featureRouter)
 * or: app.get("/api/admin/users", requireRole("admin"), handler)
 */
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
      // Audit the denied access
      const db = await getDb();
      if (db) {
        await db.insert(auditLogs).values({
          userId: payload.userId,
          tenantId: payload.tenantId,
          action: "access_denied",
          entityType: "rbac",
          ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress,
          metadata: { module, route: req.originalUrl, role: payload.role },
          auditStatus: "blocked",
        });
      }
      return res.status(403).json({
        error: "ليس لديك صلاحية الوصول لهذا القسم",
        code: "FORBIDDEN",
        requiredModule: module,
        yourRole: payload.role,
      });
    }

    // Attach user info to request for downstream handlers
    (req as any).authUser = payload;
    (req as any).permissions = permissions;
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
      const db = await getDb();
      if (db) {
        await db.insert(auditLogs).values({
          userId: payload.userId,
          tenantId: payload.tenantId,
          action: "role_denied",
          entityType: "rbac",
          ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress,
          metadata: { requiredRoles: roles, actualRole: payload.role, route: req.originalUrl },
          auditStatus: "blocked",
        });
      }
      return res.status(403).json({
        error: "هذا الإجراء يتطلب صلاحية أعلى",
        code: "ROLE_FORBIDDEN",
        requiredRoles: roles,
        yourRole: payload.role,
      });
    }

    (req as any).authUser = payload;
    next();
  };
}

/**
 * Auto-RBAC middleware: extracts module from the request URL path
 * and enforces permission check. Apply to all /api/* routes.
 */
export function autoRbacMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Skip auth endpoints themselves
    if (req.path.startsWith("/auth") || req.path === "/health") {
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

    // Extract module from URL: /api/fleet/vehicles → fleet
    const pathParts = req.path.replace(/^\/api\//, "").split("/").filter(Boolean);
    const module = pathParts[0] || "dashboard";

    const permissions = await getUserPermissions(payload.role, payload.tenantId);
    if (!hasPermission(permissions, module)) {
      const db = await getDb();
      if (db) {
        await db.insert(auditLogs).values({
          userId: payload.userId,
          tenantId: payload.tenantId,
          action: "access_denied",
          entityType: "rbac",
          ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress,
          metadata: { module, route: req.originalUrl, role: payload.role },
          auditStatus: "blocked",
        });
      }
      return res.status(403).json({
        error: "ليس لديك صلاحية الوصول",
        code: "FORBIDDEN",
        module,
      });
    }

    (req as any).authUser = payload;
    (req as any).permissions = permissions;
    next();
  };
}
