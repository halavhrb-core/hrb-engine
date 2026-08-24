/**
 * HRB Tenant Guard
 * - استخراج tenant_id من المستخدم المصادق فقط (لا X-Tenant-ID من المتصفح)
 * - منع cross-tenant access
 * - تسجيل المحاولات المرفوضة في Audit
 */

import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { generateCorrelationId } from "./errorHandler";

// Audit log للمحاولات المرفوضة
const deniedAttempts: Array<{
  cid: string;
  actor: string;
  actor_tenant: string;
  requested_tenant: string;
  action: string;
  timestamp: number;
}> = [];

export function logDeniedAttempt(
  actor: string,
  actorTenant: string,
  requestedTenant: string,
  action: string,
): void {
  const cid = generateCorrelationId();
  const fingerprint = (value: string) =>
    createHash("sha256").update(value).digest("hex").slice(0, 12);
  const safeAction =
    action.replace(/[^A-Za-z0-9:_-]/g, "_").slice(0, 80) || "unknown";
  deniedAttempts.push({
    cid,
    actor: fingerprint(actor),
    actor_tenant: fingerprint(actorTenant),
    requested_tenant: fingerprint(requestedTenant),
    action: safeAction,
    timestamp: Date.now(),
  });
  if (deniedAttempts.length > 500) deniedAttempts.splice(0, 50);
  console.warn(
    `[HRB RBAC] DENIED cid=${cid} action=${safeAction} identities=HASHED`,
  );
}

export function getDeniedAttempts() {
  return deniedAttempts.slice(-50).reverse();
}

/**
 * استخراج tenant_id من المستخدم المصادق
 * لا نثق في X-Tenant-ID من المتصفح
 */
export function getTenantFromUser(
  user: Record<string, unknown> | null | undefined,
): string {
  if (!user) return "default";
  // tenant_id مخزن في user record من قاعدة البيانات
  return (user.tenantId as string) ?? (user.tenant_id as string) ?? "default";
}

/**
 * التحقق من أن المستخدم ينتمي للـ tenant المطلوب
 */
export function assertSameTenant(
  user: Record<string, unknown> | null | undefined,
  requestedTenantId: string,
  action: string = "unknown",
): void {
  const actorTenant = getTenantFromUser(user);
  const actor = String(user?.id ?? "anonymous");

  if (actorTenant !== requestedTenantId) {
    logDeniedAttempt(actor, actorTenant, requestedTenantId, action);
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `ليس لديك صلاحية الوصول إلى هذه البيانات [${generateCorrelationId()}]`,
    });
  }
}

/**
 * التحقق من الدور (RBAC)
 */
export function assertRole(
  user: Record<string, unknown> | null | undefined,
  requiredRole: "admin" | "owner" | "user",
  action: string = "unknown",
): void {
  const userRole = (user?.role as string) ?? "user";
  const actor = String(user?.id ?? "anonymous");
  const tenantId = getTenantFromUser(user);

  const roleHierarchy = { owner: 3, admin: 2, user: 1 };
  const userLevel = roleHierarchy[userRole as keyof typeof roleHierarchy] ?? 1;
  const requiredLevel = roleHierarchy[requiredRole] ?? 1;

  if (userLevel < requiredLevel) {
    logDeniedAttempt(
      actor,
      tenantId,
      tenantId,
      `${action}:role_required=${requiredRole}`,
    );
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `هذه العملية تتطلب صلاحية ${requiredRole === "admin" ? "مدير" : "مالك"} [${generateCorrelationId()}]`,
    });
  }
}
