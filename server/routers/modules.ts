import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  ENTERPRISE_MODULE_CATALOG,
  MODULE_CODES,
  normalizeEnabledModules,
  resolveEnabledModules,
} from "../../shared/enterprise-modules";
import { auditLogs, tenants } from "../../drizzle/schema";
import { getDb } from "../db";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type TenantRow = typeof tenants.$inferSelect;

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Invalid legacy JSON is ignored; the original value is not overwritten until an admin saves.
    }
  }

  return {};
}

async function findTenantForUser(db: Database, tenantRef?: string | null): Promise<TenantRow> {
  const normalizedRef = tenantRef?.trim();
  const numericId = normalizedRef ? Number.parseInt(normalizedRef, 10) : Number.NaN;

  if (Number.isSafeInteger(numericId) && numericId > 0) {
    const rows = await db.select().from(tenants).where(eq(tenants.id, numericId)).limit(1);
    if (rows[0]) return rows[0];
  }

  // Existing authentication records use "default" while the seeded operating tenant is BURQ.
  // This is a compatibility lookup only; the tenant is still derived from the authenticated user.
  const tenantCode = !normalizedRef || normalizedRef === "default" ? "BURQ" : normalizedRef;
  const rows = await db.select().from(tenants).where(eq(tenants.code, tenantCode)).limit(1);
  if (rows[0]) return rows[0];

  throw new TRPCError({
    code: "NOT_FOUND",
    message: "لم يتم العثور على المؤسسة المرتبطة بهذه الجلسة",
  });
}

function publicTenantConfiguration(tenant: TenantRow) {
  return {
    tenant: {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      plan: tenant.plan,
      status: tenant.status,
    },
    enabledModules: resolveEnabledModules(tenant.settings, tenant.code),
    catalog: ENTERPRISE_MODULE_CATALOG,
  };
}

export const modulesRouter = router({
  /** Returns the authoritative module configuration for the authenticated tenant. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    }

    const tenant = await findTenantForUser(db, ctx.user.tenantId);
    return publicTenantConfiguration(tenant);
  }),

  /**
   * Admin-only update. Core ERP modules are always retained; only sector/service packages
   * can effectively be enabled or disabled. Existing tenant settings are preserved.
   */
  setEnabledModules: adminProcedure
    .input(z.object({ enabledModules: z.array(z.enum(MODULE_CODES)).max(MODULE_CODES.length) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      }

      const tenant = await findTenantForUser(db, ctx.user.tenantId);
      const currentSettings = asRecord(tenant.settings);
      const enterpriseSettings = asRecord(currentSettings.enterprise);
      const previousModules = resolveEnabledModules(tenant.settings, tenant.code);
      const enabledModules = normalizeEnabledModules(input.enabledModules);
      const nextSettings = {
        ...currentSettings,
        enterprise: {
          ...enterpriseSettings,
          enabledModules,
          updatedAt: new Date().toISOString(),
          updatedBy: ctx.user.id,
        },
      };

      await db.update(tenants).set({ settings: nextSettings }).where(eq(tenants.id, tenant.id));
      await db.insert(auditLogs).values({
        userId: ctx.user.id,
        tenantId: String(tenant.id),
        action: "tenant_modules_updated",
        entityType: "tenant",
        entityId: String(tenant.id),
        metadata: { previousModules, enabledModules },
        auditStatus: "success",
      });

      return {
        ...publicTenantConfiguration({ ...tenant, settings: nextSettings }),
        success: true as const,
      };
    }),
});
