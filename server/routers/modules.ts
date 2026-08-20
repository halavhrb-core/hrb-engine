import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  ENTERPRISE_MODULE_CATALOG,
  MODULE_CODES,
  normalizeEnabledModules,
  resolveEnabledModules,
} from "../../shared/enterprise-modules";
import { tenants } from "../../drizzle/schema";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";
import { checkRouteAccess, getModuleForRoute, getUserPermissions } from "../auth/rbac";
import { platformOwnerProcedure, protectedProcedure, router } from "../_core/trpc";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";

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

// tenants.id is varchar in the deployed table — the tenant key is textual
// ('burq-ghaith'), not numeric.
async function findTenantById(db: Database, tenantId: string): Promise<TenantRow> {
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
    const rows = await db.select().from(tenants).where(eq(tenants.id, "BURQ")).limit(1);
    if (rows[0]) return rows[0];

    throw new TRPCError({
      code: "NOT_FOUND",
      message: "لم يتم العثور على المؤسسة الافتراضية المرتبطة بهذه الجلسة",
    });
  }

  // The tenant key is textual in the deployed schema — tenants.id is varchar and
  // this platform's tenant is 'burq-ghaith'. Two numeric gates stood here: a
  // /^[1-9]\d*$/ test and a Number.isSafeInteger check behind it. The regex
  // rejected every textual key, so every call to this router threw FORBIDDEN,
  // deterministically, for every user.
  //
  // modules.current supplies the sidebar's module list and modules.canAccessRoute
  // is what RouteGuard consults before rendering any page. Both live in this file.
  // The owner's control room was never missing — it was behind a failing coercion.
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(normalizedRef)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "مرجع المؤسسة في الجلسة غير صالح",
    });
  }
  return findTenantById(db, normalizedRef);
}

function tenantSummary(tenant: TenantRow) {
  return {
    id: tenant.id,
    code: tenant.id,
    name: tenant.name,
    plan: tenant.plan,
    status: tenant.isActive ? "active" : "suspended",
    enabledModules: resolveEnabledModules(tenant.settings, tenant.id),
  };
}

function publicTenantConfiguration(
  tenant: TenantRow,
  access: {
    role: string;
    permissions: string[];
    isPlatformOwner: boolean;
    shell: "PLATFORM_OWNER" | "TENANT_ADMIN" | "TENANT_USER";
  },
) {
  return {
    tenant: {
      id: tenant.id,
      code: tenant.id,
      name: tenant.name,
      plan: tenant.plan,
      status: tenant.isActive ? "active" : "suspended",
    },
    enabledModules: resolveEnabledModules(tenant.settings, tenant.id),
    catalog: ENTERPRISE_MODULE_CATALOG,
    access,
  };
}

async function accessForUser(
  role: string,
  tenantRef?: string | null,
  userId?: number,
): Promise<{
  role: string;
  permissions: string[];
  isPlatformOwner: boolean;
  shell: "PLATFORM_OWNER" | "TENANT_ADMIN" | "TENANT_USER";
}> {
  const isPlatformOwner = isPlatformOwnerIdentity({ id: Number(userId), role });
  return {
    role,
    permissions: await getUserPermissions(role, tenantRef || "default"),
    isPlatformOwner,
    // The browser receives only this boolean; the server allow-list is never exposed.
    shell: isPlatformOwner ? "PLATFORM_OWNER" : role === "admin" ? "TENANT_ADMIN" : "TENANT_USER",
  };
}

export const modulesRouter = router({
  /** Returns the authoritative module configuration and RBAC context for the session. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      // This branch previously returned all fourteen modules, permissions ["*"], a
      // hardcoded tenant named "العميل اللوجستي", and role: ctx.user.role || "admin",
      // so a caller with no role became an administrator whenever the database was
      // unreachable. That makes taking the database down a profitable attack rather
      // than an outage: an attacker who can exhaust connections gains owner-level
      // access to the control room.
      //
      // It is the fourth instance of the same pattern in this repository, after
      // DEMO_USERS in auth/router.ts, the unsigned token branch in _core/context.ts,
      // and the open branch in assertEnterpriseAccess. The pattern is an architectural
      // decision that the platform should keep working without a database; that is
      // defensible in development and indefensible in production, and the two were
      // never distinguished.
      //
      // The compiler had been reporting this as a type error in Layout.tsx — string[]
      // not assignable to ModuleCode[] — and the `as string[]` cast existed to silence
      // it. See release-evidence/TYPE_SUPPRESSION_CENSUS.md.
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "قاعدة البيانات غير متاحة — لا يمكن تحديد الوحدات المفعّلة",
      });
    }

    const tenant = await findTenantForUser(db, ctx.user.tenantId);
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id);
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

  /**
   * Enables one package for the authenticated tenant only. This is deliberately
   * narrower than the platform-owner package editor: it accepts no tenant id and
   * therefore cannot be used to alter another organisation's configuration.
   */
  activateCurrentTenantModule: protectedProcedure
    .input(z.object({ moduleCode: z.enum(MODULE_CODES) }))
    .mutation(async ({ ctx, input }) => {
      const isTenantAdmin = ctx.user.role === "admin";
      const isPlatformOwner = isPlatformOwnerIdentity({ id: ctx.user.id, role: ctx.user.role });
      if (!isTenantAdmin && !isPlatformOwner) {
        throw new TRPCError({ code: "FORBIDDEN", message: "يتطلب تفعيل الحزمة مدير المؤسسة" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });

      const tenant = await findTenantForUser(db, ctx.user.tenantId);
      const currentSettings = asRecord(tenant.settings);
      const enterpriseSettings = asRecord(currentSettings.enterprise);
      const previousModules = resolveEnabledModules(tenant.settings, tenant.id);
      const enabledModules = normalizeEnabledModules([...previousModules, input.moduleCode]);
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
      await recordAuditEvent({
        userId: ctx.user.id,
        tenantId: String(tenant.id),
        action: "tenant_module_self_activated",
        entityType: "tenant",
        entityId: String(tenant.id),
        metadata: { moduleCode: input.moduleCode, previousModules, enabledModules },
        auditStatus: "success",
      });
      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id);
      return { ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access), success: true as const };
    }),

  /** Admin-only package configuration for one explicitly selected tenant. */
  tenantConfig: platformOwnerProcedure
    .input(z.object({ tenantId: z.string().trim().min(1).max(64) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      }

      const tenant = await findTenantById(db, input.tenantId);
      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id);
      return publicTenantConfiguration(tenant, access);
    }),

  /** Server-authoritative permission check used by route guards. */
  canAccessRoute: protectedProcedure
    .input(z.object({ route: z.string().min(1).max(512) }))
    .query(async ({ ctx, input }) => {
      const module = getModuleForRoute(input.route);
      const db = await getDb();
      if (!db) {
        // This is the gate RouteGuard consults before rendering any page. Returning
        // allowed: true when the database is unreachable opened every route in the
        // platform — including the owner control room and the privacy centre — to any
        // authenticated caller, because authentication is not authorisation.
        //
        // Failing closed here means an outage locks the platform rather than unlocking
        // it. That is the correct direction for a permission check: a gate that cannot
        // read its rules must not assume permission.
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة — لا يمكن التحقق من صلاحية الوصول",
        });
      }
      const allowed = await checkRouteAccess(
        ctx.user.role,
        input.route,
        ctx.user.tenantId || "default",
        ctx.user.id,
      );

      return { allowed, module };
    }),

  /**
   * Admin-only update. Core ERP modules are always retained; only sector/service packages
   * can effectively be enabled or disabled. Existing tenant settings are preserved.
   */
  setEnabledModules: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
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
      const previousModules = resolveEnabledModules(tenant.settings, tenant.id);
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
      await recordAuditEvent({
        userId: ctx.user.id,
        tenantId: String(tenant.id),
        action: "tenant_modules_updated",
        entityType: "tenant",
        entityId: String(tenant.id),
        metadata: {
          tenantCode: tenant.id,
          previousModules,
          enabledModules,
          actorTenantId: ctx.user.tenantId,
        },
        auditStatus: "success",
      });

      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id);
      return {
        ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access),
        success: true as const,
      };
    }),
});
