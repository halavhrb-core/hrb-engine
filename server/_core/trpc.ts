import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import type { ModuleCode } from "@shared/enterprise-modules";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";
import { assertLegalDataAdmission, LEGAL_DATA_GATE_NAME_AR } from "./legalDataAdmission";
import { resolveTenantId } from "./tenant";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cid = generateCorrelationId();
    const hasSql = /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(error.message ?? "");
    if (hasSql) console.error(`[HRB DB Error] cid=${cid}`, error.message?.substring(0, 200));
    return {
      ...shape,
      message: hasSql ? `خطأ في قاعدة البيانات [${cid}]` : shape.message,
      data: { ...shape.data, stack: undefined },
    };
  },
});

export const router = t.router;
export const openProcedure = t.procedure;

const OPEN_PATHS = new Set([
  "system.health",
  "system.subscriptionPolicy",
  "system.legalPolicy",
  "auth.me",
  "auth.logout",
  "msOAuth.getLoginUrl",
]);

const REAL_DATA_PATH_PREFIXES = [
  "employees.",
  "spareParts.",
  "invoices.",
  "hr.",
  "projects.",
  "appModules.",
  "integrations.",
  "aiOrchestrator.",
];

/**
 * Routers already proven tenant-safe but still containing real financial data or
 * tenant-held integration credentials. Their existing procedure type is retained
 * for compatibility while admission/admin controls are imposed centrally.
 */
export const CENTRAL_ADMISSION_PATH_PREFIXES = [
  "accounting.",
  "chartOfAccounts.",
  "aiProviders.",
  "apiKeys.",
] as const;

export const SENSITIVE_TENANT_ADMIN_PATH_PREFIXES = [
  "aiProviders.",
  "apiKeys.",
] as const;

export const TENANT_PROVEN_PATH_PREFIXES = [
  "dashboard.",
  "shipments.",
  "vehicles.",
  "drivers.",
  "customers.",
  "trips.",
  ...CENTRAL_ADMISSION_PATH_PREFIXES,
] as const;

function pathStartsWith(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some(prefix => path.startsWith(prefix));
}

function assertLegacyBusinessRouteClosed(path: string, user: NonNullable<TrpcContext["user"]>): void {
  if (!REAL_DATA_PATH_PREFIXES.some(prefix => path.startsWith(prefix))) return;
  resolveTenantId(user);
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: `${LEGAL_DATA_GATE_NAME_AR} مغلقة دائماً لهذا المسار حتى اكتمال عزل استعلاماته واختبارات منع العبور بين المؤسسات`,
  });
}

const publicPolicy = t.middleware(async opts => {
  const path = opts.path ?? "";
  if (OPEN_PATHS.has(path)) return opts.next();
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  assertLegacyBusinessRouteClosed(path, opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

export const publicProcedure = t.procedure.use(publicPolicy);

const requireUser = t.middleware(async opts => {
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  assertLegacyBusinessRouteClosed(opts.path ?? "", opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

const requireTenant = t.middleware(async opts => {
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  const tenantId = resolveTenantId(opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

const requireLegalAdmission = t.middleware(async opts => {
  const tenantId = (opts.ctx as TrpcContext & { tenantId?: string }).tenantId;
  if (!tenantId) throw new TRPCError({ code: "FORBIDDEN", message: "تعذر التحقق من المؤسسة" });
  await assertLegalDataAdmission(tenantId);
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

const requireCentralAdmissionWhenNeeded = t.middleware(async opts => {
  const path = opts.path ?? "";
  if (!pathStartsWith(path, CENTRAL_ADMISSION_PATH_PREFIXES)) return opts.next();
  const tenantId = (opts.ctx as TrpcContext & { tenantId?: string }).tenantId;
  if (!tenantId) throw new TRPCError({ code: "FORBIDDEN", message: "تعذر التحقق من المؤسسة" });
  await assertLegalDataAdmission(tenantId);
  return opts.next({ ctx: { ...opts.ctx, tenantId } });
});

const requireSensitiveTenantAdminWhenNeeded = t.middleware(async opts => {
  const path = opts.path ?? "";
  if (!pathStartsWith(path, SENSITIVE_TENANT_ADMIN_PATH_PREFIXES)) return opts.next();
  if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  }
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

const requireAdmin = t.middleware(async opts => {
  if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  }
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

function enterpriseAccessMiddleware(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.middleware(async ({ ctx, next }) => {
    if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
    const enterpriseAccess = await assertEnterpriseAccess(ctx.user, moduleCode, requiredPermissions);
    return next({ ctx: { ...ctx, user: ctx.user, enterpriseAccess } });
  });
}

export const protectedProcedure = t.procedure
  .use(requireUser)
  .use(requireTenant)
  .use(requireSensitiveTenantAdminWhenNeeded)
  .use(requireCentralAdmissionWhenNeeded);

export const tenantProcedure = t.procedure
  .use(requireUser)
  .use(requireTenant)
  .use(requireSensitiveTenantAdminWhenNeeded)
  .use(requireCentralAdmissionWhenNeeded);

export const admittedTenantProcedure = t.procedure
  .use(requireUser)
  .use(requireTenant)
  .use(requireLegalAdmission);

export function enterpriseProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure
    .use(requireUser)
    .use(requireTenant)
    .use(requireCentralAdmissionWhenNeeded)
    .use(enterpriseAccessMiddleware(moduleCode, requiredPermissions));
}

export function admittedEnterpriseProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure
    .use(requireUser)
    .use(requireTenant)
    .use(requireLegalAdmission)
    .use(enterpriseAccessMiddleware(moduleCode, requiredPermissions));
}

export const adminProcedure = t.procedure.use(requireAdmin);

export const platformOwnerProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    const isOwner = Boolean(ctx.user) && isPlatformOwnerIdentity({ id: Number(ctx.user!.id), role: ctx.user!.role });
    if (!ctx.user || !isOwner) {
      throw new TRPCError({ code: "FORBIDDEN", message: "هذا الإجراء مخصص لمالك المنصة" });
    }
    return next({ ctx: { ...ctx, user: ctx.user } });
  }),
);

export function enterpriseAdminProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure
    .use(requireAdmin)
    .use(requireTenant)
    .use(requireCentralAdmissionWhenNeeded)
    .use(enterpriseAccessMiddleware(moduleCode, requiredPermissions));
}

export function admittedEnterpriseAdminProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure
    .use(requireAdmin)
    .use(requireTenant)
    .use(requireLegalAdmission)
    .use(enterpriseAccessMiddleware(moduleCode, requiredPermissions));
}
