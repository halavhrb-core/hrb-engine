import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";

const LEGACY_DEFAULT_TENANT_ID = 1;

/**
 * Resolve the numeric tenant ID only from the trusted authenticated user context.
 * The explicit legacy value "default" remains temporarily mapped to BURQ tenant 1.
 * Missing, malformed, negative, fractional, injected, or unsafe values fail closed.
 */
export function resolveTenantId(user: User): number {
  const tenantRef = user.tenantId?.trim();

  if (tenantRef === "default") return LEGACY_DEFAULT_TENANT_ID;

  if (!tenantRef || !/^[1-9]\d*$/.test(tenantRef)) {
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
