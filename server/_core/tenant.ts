import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import { ENV } from "./env";

type TenantAwareUser = User & { tenantId?: string | null };

/** Resolve tenant only from the authenticated server-side user record. */
export function resolveTenantId(user: User | null): string {
  if (!user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "يجب تسجيل الدخول" });
  }

  const tenantId = ((user as TenantAwareUser).tenantId ?? ENV.defaultTenantId).trim();
  if (!tenantId || tenantId === "1") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "تعذر تحديد المؤسسة المرتبطة بالحساب",
    });
  }
  return tenantId;
}
