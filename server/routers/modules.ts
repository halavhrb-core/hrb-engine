import { platformOwnerContentDestination } from "../../shared/platform-owner-routes";
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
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
import { adminProcedure, platformOwnerProcedure, protectedProcedure, router } from "../_core/trpc";
import { tenantActivity } from "../auth/tenantActivity";
import { evaluateLegalDataAdmission } from "../_core/legalDataAdmission";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { isTenantAdminRole } from "../auth/tenantAdminRole";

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

  // A missing tenant is not an alias for a customer. Historically "default"
  // was rewritten to BURQ, which made a platform-owner refresh render the
  // prospect's workspace. Unprovisioned identities now fail closed instead.
  if (!normalizedRef || normalizedRef === "default" || normalizedRef === "platform") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "هذا الحساب غير مرتبط بمؤسسة مستأجرة مفعلة",
    });
  }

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
  tenantRole?: string | null,
): Promise<{
  role: string;
  permissions: string[];
  isPlatformOwner: boolean;
  shell: "PLATFORM_OWNER" | "TENANT_ADMIN" | "TENANT_USER";
}> {
  const isPlatformOwner = isPlatformOwnerIdentity({ id: Number(userId), role });
  const isTenantAdmin = role === "admin" && isTenantAdminRole(tenantRole);
  const effectiveRole = isTenantAdmin ? "admin" : tenantRole || role;
  return {
    role: effectiveRole,
    permissions: await getUserPermissions(effectiveRole, tenantRef || "default"),
    isPlatformOwner,
    shell: isPlatformOwner ? "PLATFORM_OWNER" : isTenantAdmin ? "TENANT_ADMIN" : "TENANT_USER",
  };
}

async function platformOwnerConfiguration(role: string, userId: number) {
  return {
    // This is a platform scope descriptor, not a row in tenants and not a
    // subscription. It keeps the existing client contract stable without
    // impersonating any customer workspace.
    tenant: {
      id: "platform",
      code: "HRB",
      name: "HRB Platform",
      plan: "platform",
      status: "active" as const,
    },
    enabledModules: [...MODULE_CODES],
    catalog: ENTERPRISE_MODULE_CATALOG,
    access: {
      role,
      permissions: await getUserPermissions(role, "platform"),
      isPlatformOwner: true,
      shell: "PLATFORM_OWNER" as const,
    },
  };
}

export const modulesRouter = router({
  /** Returns the authoritative module configuration and RBAC context for the session. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "قاعدة البيانات غير متاحة — لا يمكن تحديد الوحدات المفعّلة",
      });
    }

    if (isPlatformOwnerIdentity({ id: ctx.user.id, role: ctx.user.role })) {
      return { ...await platformOwnerConfiguration(ctx.user.role, ctx.user.id), activityTemplate: null, activityLabel: null };
    }

    const tenant = await findTenantForUser(db, ctx.user.tenantId);
    const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id, ctx.user.tenantRole);
    const scope = await tenantActivity(db, tenant.id, resolveEnabledModules(tenant.settings, tenant.id));
    return { ...publicTenantConfiguration(tenant, access), ...scope };
  }),

  /** Platform-owner view of tenant package status. No settings or secrets are exposed. */
  listTenants: platformOwnerProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    }

    const rows = await db.select().from(tenants);
    const summaries = await Promise.all(rows.map(async tenant => {
      const [scope, admission] = await Promise.all([tenantActivity(db, tenant.id, resolveEnabledModules(tenant.settings, tenant.id)), evaluateLegalDataAdmission(tenant.id)]);
      return { ...tenantSummary(tenant), ...scope, dataAdmission: { allowed: admission.allowed, reasonCodes: admission.reasonCodes } };
    }));
    return summaries.sort((left, right) => left.name.localeCompare(right.name, "ar"));
  }),

  /**
   * Enables one package for the authenticated tenant only. Platform owners must
   * select a tenant explicitly through setEnabledModules and can never mutate a
   * customer by inheriting the session tenant.
   */
  activateCurrentTenantModule: adminProcedure
    .input(z.object({ moduleCode: z.enum(MODULE_CODES) }))
    .mutation(async ({ ctx, input }) => {
      const isPlatformOwner = isPlatformOwnerIdentity({ id: ctx.user.id, role: ctx.user.role });
      if (isPlatformOwner) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "مالك المنصة يجب أن يحدد المؤسسة صراحةً قبل تعديل حزمها",
        });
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
      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id, ctx.user.tenantRole);
      return { ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access), success: true as const };
    }),

  /** Platform-owner package configuration for one explicitly selected tenant. */
  tenantConfig: platformOwnerProcedure
    .input(z.object({ tenantId: z.string().trim().min(1).max(64) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      }

      const tenant = await findTenantById(db, input.tenantId);
      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id, ctx.user.tenantRole);
      const scope = await tenantActivity(db, tenant.id, resolveEnabledModules(tenant.settings, tenant.id));
    return { ...publicTenantConfiguration(tenant, access), ...scope };
    }),

  /** Server-authoritative permission check used by route guards. */
  canAccessRoute: protectedProcedure
    .input(z.object({ route: z.string().min(1).max(512) }))
    .query(async ({ ctx, input }) => {
      const module = getModuleForRoute(input.route);
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة — لا يمكن التحقق من صلاحية الوصول",
        });
      }
      const allowed = await checkRouteAccess(
        ctx.user.role === "admin" && isTenantAdminRole(ctx.user.tenantRole)
          ? "admin"
          : (ctx.user.tenantRole || ctx.user.role),
        input.route,
        ctx.user.tenantId || "default",
        ctx.user.id,
      );

      return { allowed, module, redirectTo: isPlatformOwnerIdentity(ctx.user)
        ? platformOwnerContentDestination(input.route) : undefined };
    }),

  /**
   * Platform-owner update. The tenant id is mandatory and explicit: no fallback
   * to the owner's session scope is permitted.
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

      const tenant = await findTenantById(db, input.tenantId);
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

      const access = await accessForUser(ctx.user.role, ctx.user.tenantId, ctx.user.id, ctx.user.tenantRole);
      return {
        ...publicTenantConfiguration({ ...tenant, settings: nextSettings }, access),
        success: true as const,
      };
    }),
});
