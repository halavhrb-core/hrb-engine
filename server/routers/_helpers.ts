import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";

/**
 * Resolve the numeric tenant ID exclusively from the trusted authenticated user
 * context. Tenant-less and legacy "default" sessions fail closed: assigning a
 * tenant is an explicit administrative/migration operation, never an implicit
 * fallback to another organisation.
 */
export function resolveTenantId(user: User): number {
  const tenantRef = user.tenantId?.trim();

  if (!tenantRef || tenantRef === "default" || !/^[1-9]\d*$/.test(tenantRef)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة في الجلسة غير صالح",
    });
  }

  const tenantId = Number(tenantRef);
  if (!Number.isSafeInteger(tenantId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة في الجلسة خارج النطاق المسموح",
    });
  }

  return tenantId;
}
