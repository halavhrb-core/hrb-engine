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
import { checkRouteAccess, getModuleForRoute, getUserPermissions } from "../auth/rbac";
import { platformOwnerProcedure, protectedProcedure, router } from "../_core/trpc";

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

async function findTenantById(db: Database, tenantId: number): Promise<TenantRow> {
  const rows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (rows[0]) return rows[0];

  throw new TRPCError({
    code: "NOT_FOUND",
    message: "لم يتم العثور على المؤسسة المطلوبة",
  });
}

async function findTenantForUser(db: Database, tenantRef?: string | null): Promise<TenantRow> {
  const normalizedRef = tenantRef?.trim();

  if (!normalizedRef || normalizedRef === "default") {
    const rows = await db.select().from(tenants).where(eq(tenants.code, "BURQ")).limit(1);
    if (rows[0]) return rows[0];

    throw new TRPCError({
      code: "NOT_FOUND",
      message: "لم يتم العثور على المؤسسة الافتراضية المرتبطة بهذه الجلسة",
    });
  }

  if (!/^[1-9]\d*$/.test(normalizedRef)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة في الجلسة غير صالح",
    });
  }

  const tenantId = Number(normalizedRef);
  if (!Number.isSafeInteger(tenantId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة في الجلسة خارج النطاق المسموح",
    });
  }

  return findTenantById(db, tenantId);
}

function tenantSummary(tenant: TenantRow) {
  return {
    id: tenant.id,
    code: tenant.code,
    name: tenant.name,
    plan: tenant.plan,
    status: tenant.status,
    enabledModules: resolveEnabledModules(tenant.settings, tenant.code),
  };
}

function publicTenantConfiguration(
  tenant: TenantRow,
  access: { role: string; permissions: string[] },
) {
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
    access,
  };
}

async function accessForUser(role: string, tenantRef?: string | null) {
  return {
    role,
    permissions: await getUserPermissions(role, tenantRef || "default"),
  };
}

export const modulesRouter = router({
  /** Returns the authoritative module configuration and RBAC context for the session. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      // Demo mode: return full access when no DB is available
      return {
        tenant: {
          id: 1,
          code: "BURQ",
          name: "برق غيث اللوجستية",
          plan: "enterprise",
          status: "active",
        },
        enabledModules: ["admin","dashboard","logistics","inventory","accounting","hr","crm","documents","analytics","monitoring","projects","retail","settings","integrations"] as ModuleCode[],
        catalog: ENTERPRISE_MODULE_CATALOG,
        access: {
          role: ctx.user.role || "admin",
          permissions: ["*"],
        },
        isDemo: true,
      };
    }

    const tenant = await findTenantForUser(db, ctx.user.tenantId);
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
    return publicTenantConfiguration(tenant, access);
  }),

  /** Platform-owner view of tenant package status. No settings or secrets are exposed. */
  listTenants: platformOwnerProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    }

    const rows = await db.select().from(tenants);
    return rows
      .map(tenantSummary)
      .sort((left, right) => left.name.localeCompare(right.name, "ar"));
  }),

  /** Admin-only package configuration for one explicitly selected tenant. */
  tenantConfig: platformOwnerProcedure
    .input(z.object({ tenantId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      }

      const tenant = await findTenantById(db, input.tenantId);
      const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
      return publicTenantConfiguration(tenant, access);
    }),

  /** Server-authoritative permission check used by route guards. */
  canAccessRoute: protectedProcedure
    .input(z.object({ route: z.string().min(1).max(512) }))
    .query(async ({ ctx, input }) => {
      const module = getModuleForRoute(input.route);
      // Demo mode: allow all routes when user is authenticated
      const db = await getDb();
      if (!db) {
        return { allowed: true, module };
      }
      const allowed = await checkRouteAccess(
        ctx.user.role,
        input.route,
        ctx.user.tenantId || "default",
      );

      return { allowed, module };
    }),

  /**
   * Admin-only update. Core ERP modules are always retained; only sector/service packages
   * can effectively be enabled or disabled. Existing tenant settings are preserved.
   */
  setEnabledModules: platformOwnerProcedure
    .input(z.object({
      tenantId: z.number().int().positive().optional(),
      enabledModules: z.array(z.enum(MODULE_CODES)).max(MODULE_CODES.length),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      }

      const tenant = input.tenantId
        ? await findTenantById(db, input.tenantId)
        : await findTenantForUser(db, ctx.user.tenantId);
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
        metadata: {
          tenantCode: tenant.code,
          previousModules,
          enabledModules,
          actorTenantId: ctx.user.tenantId,
        },
        auditStatus: "success",
      });

      const access = await accessForUser(ctx.user.role, ctx.user.tenantId);
      return {
        ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access),
        success: true as const,
      };
    }),
});
