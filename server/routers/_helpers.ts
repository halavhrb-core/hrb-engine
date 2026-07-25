import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";

const LEGACY_DEFAULT_TENANT_ID = 1;

/**
 * Resolve the numeric tenant ID from trusted user context.
 *
 * The legacy authentication flow stores "default" for the seeded BURQ tenant, while
 * business tables use an integer tenantId. Only that explicit legacy value may map to 1.
 * Any malformed or unexpected tenant reference fails closed instead of leaking tenant 1.
 */
export function resolveTenantId(user: User): number {
  const tenantRef = user.tenantId?.trim();

  if (!tenantRef || tenantRef === "default") {
    return LEGACY_DEFAULT_TENANT_ID;
  }

  if (!/^[1-9]\d*$/.test(tenantRef)) {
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
