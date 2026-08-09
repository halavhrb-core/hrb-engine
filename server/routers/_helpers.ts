import { TRPCError } from "@trpc/server";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";

const LEGACY_DEFAULT_TENANT_ID = 1;

/**
 * Resolve the numeric tenant ID from trusted user context.
 *
 * The legacy authentication flow stores "default" for the seeded BURQ tenant, while
 * business tables use an integer tenantId. Only that explicit legacy value may map to 1.
 * A missing, malformed, or unexpected tenant reference fails closed.
 */
export function resolveTenantId(user: User): number {
  const tenantRef = user.tenantId?.trim();

  if (!tenantRef) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة مفقود من الجلسة",
    });
  }

  if (tenantRef === "default") {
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

/** Never convert an infrastructure outage into an empty business result. */
export async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "قاعدة البيانات غير متاحة حاليًا",
    });
  }

  return db;
}
