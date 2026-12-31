import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";

export type TenantAwareUser = User & {
  tenantId?: string | null;
  tenantRole?: string | null;
};

/**
 * Resolve a tenant only from a server-verified membership attached to the
 * authenticated user. Client headers and environment defaults are never used.
 */
export function resolveTenantId(user: User | null): string {
  if (!user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "يجب تسجيل الدخول" });
  }

  const tenantId = ((user as TenantAwareUser).tenantId ?? "").trim();
  if (!tenantId || tenantId === "1" || tenantId.toLowerCase() === "default" || tenantId.toLowerCase() === "platform") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "لا توجد مؤسسة مفعلة وآمنة مرتبطة بهذا الحساب",
    });
  }

  if (!/^[a-z0-9][a-z0-9_-]{2,63}$/i.test(tenantId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "معرف المؤسسة غير صالح",
    });
  }

  return tenantId;
}
