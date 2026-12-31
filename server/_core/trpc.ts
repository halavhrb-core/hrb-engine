import { CONNECTION_METADATA_PATHS } from "../../shared/connection-setup";
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import type { ModuleCode } from "@shared/enterprise-modules";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { isPlatformSupportIdentity } from "../auth/platformSupport";
import { runWithAiExecutionContext } from "./aiExecutionContext";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";
import {
  assertLegalDataAdmission,
  LEGAL_DATA_GATE_NAME_AR,
} from "./legalDataAdmission";
import { resolveTenantId } from "./tenant";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cid = generateCorrelationId();
    const hasSql =
      /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(
        error.message ?? "",
      );
    if (hasSql) console.error(`[HRB DB Error] cid=${cid} detail=REDACTED`);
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
  // Opaque, high-entropy bootstrap lookup only. It returns the business label
  // and token state; tenant identity, source configuration and operational data
  // remain behind authenticated tenant + Legal Data Admission procedures.
  "retailOperationalControls.closure.resolveBootstrap",
]);

// These procedures predate the task-bound worker API. They remain available to
// the business owner for administrative inspection, but a worker must use
// closureAutomation.worker.* where authority is checked against the exact task,
// team and canonical store/warehouse. This prevents a broad/null scope from
// becoming a second worker ingress.
const OWNER_ONLY_LEGACY_RETAIL_CLOSURE_PATHS = new Set([
  "retailOperationalControls.closure.myTaskQueue",
  "retailOperationalControls.closure.recordObservation",
  "retailOperationalControls.closure.setTaskStatus",
]);

const REAL_DATA_PATH_PREFIXES = [
  "employees.",
  "spareParts.",
  "appModules.",
  "integrations.",
  "aiOrchestrator.",
  // This legacy bridge mutates inventory and posts journal entries using a
  // historical tenant fallback/account placeholders. Keep it fail-closed until
  // its tenant and chart-of-accounts invariants have executing DB coverage.
  "logisticsAccounting.",
  // The source registry currently stores a claimed storage path and digest but
  // does not persist the supplied content to the HRB-owned object store in the
  // same transaction. Keep both write and refresh surfaces closed until that
  // durability/rollback contract has executing coverage.
  "sourceStore.",
  "refreshPipeline.",
];

// Ingestion Core is tenant-proven, but unlike ordinary tenant-scoped reads it is
// a production-data admission boundary. Every protected ingestionCore procedure
// therefore additionally requires the Legal Data Admission Gate to be APPROVED.
const PROTECTED_REAL_DATA_ADMISSION_PREFIXES = [
  // `ingestionCoreRouter` is mounted as `ingestion` in appRouter. Keeping the
  // implementation name as well protects direct/legacy mounts, while the
  // mounted path is the production boundary that must match.
  "ingestion.",
  "ingestionCore.",
] as const;

/**
 * Namespaces whose application queries have an enforced server-side tenant key
 * and cross-tenant regression coverage. This list is evidence, not a bypass:
 * each namespace still has its own enterprise procedure and permission checks.
 */
export const TENANT_PROVEN_PATH_PREFIXES = [
  "dashboard.",
  "shipments.",
  "vehicles.",
  "drivers.",
  "customers.",
  "trips.",
  "accounting.",
  "chartOfAccounts.",
  "aiProviders.",
  "apiKeys.",
  "hr.",
  "ilm.",
  "invoices.",
  "projects.",
  "dlq.",
  "sensitiveData.",
  "contracts.",
  "contextMap.",
  "reliability.",
  "security.",
] as const;

function assertLegacyBusinessRouteClosed(
  path: string,
  user: NonNullable<TrpcContext["user"]>,
): void {
  // Only tenant-scoped setup/verification procedures are reopened; legacy keys/data routes stay closed.
  if ((CONNECTION_METADATA_PATHS as readonly string[]).includes(path)) return;
  if (!REAL_DATA_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) return;
  resolveTenantId(user);
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: `${LEGAL_DATA_GATE_NAME_AR} مغلقة دائماً لهذا المسار حتى اكتمال عزل استعلاماته واختبارات منع العبور بين المؤسسات`,
  });
}

function assertLegacyRetailClosureOwnerOnly(
  path: string,
  user: NonNullable<TrpcContext["user"]>,
): void {
  if (!OWNER_ONLY_LEGACY_RETAIL_CLOSURE_PATHS.has(path)) return;
  const tenantRole = user.tenantRole?.trim().toLowerCase();
  if (user.role === "admin" && ["owner", "business_owner"].includes(tenantRole || "")) return;
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "RETAIL_CLOSURE_TASK_BOUND_WORKER_ROUTE_REQUIRED",
  });
}

const publicPolicy = t.middleware(async (opts) => {
  const path = opts.path ?? "";
  if (OPEN_PATHS.has(path)) return opts.next();
  if (!opts.ctx.user)
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  assertLegacyBusinessRouteClosed(path, opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

export const publicProcedure = t.procedure.use(publicPolicy);

const requireUser = t.middleware(async (opts) => {
  if (!opts.ctx.user)
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  assertLegacyBusinessRouteClosed(opts.path ?? "", opts.ctx.user);
  assertLegacyRetailClosureOwnerOnly(opts.path ?? "", opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
});

const requireTenant = t.middleware(async (opts) => {
  if (!opts.ctx.user)
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  const tenantId = resolveTenantId(opts.ctx.user);
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

const requireLegalAdmission = t.middleware(async (opts) => {
  const tenantId = (opts.ctx as TrpcContext & { tenantId?: string }).tenantId;
  if (!tenantId)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "تعذر التحقق من المؤسسة",
    });
  await assertLegalDataAdmission(tenantId);
  if (!opts.ctx.user)
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });

  // The AsyncLocalStorage scope reaches every downstream middleware/resolver and
  // async operation. Legacy internal AI helpers can therefore fail closed unless
  // they were reached from an authenticated tenant whose Legal Data Admission
  // Gate has already approved external processing.
  return runWithAiExecutionContext(
    {
      tenantId,
      userId: String(opts.ctx.user.id),
      procedurePath: opts.path ?? "",
      externalProcessingApproved: true,
    },
    () => opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user!, tenantId } }),
  );
});

const requireProtectedRealDataAdmission = t.middleware(async (opts) => {
  const path = opts.path ?? "";
  if (
    !PROTECTED_REAL_DATA_ADMISSION_PREFIXES.some((prefix) => path.startsWith(prefix))
  ) {
    return opts.next();
  }
  const tenantId = (opts.ctx as TrpcContext & { tenantId?: string }).tenantId;
  if (!tenantId)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "تعذر التحقق من المؤسسة",
    });
  await assertLegalDataAdmission(tenantId);
  if (!opts.ctx.user)
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

export const protectedProcedure = t.procedure
  .use(requireUser)
  .use(requireTenant)
  .use(requireProtectedRealDataAdmission);

// Bootstrapping the navigation is the only shared read for platform and
// tenant sessions. Never use a customer's tenant id for the platform shell.
export const navigationProcedure = t.procedure.use(requireUser).use(
  t.middleware(async ({ ctx, path, type, next }) => {
    const user = ctx.user;
    if (!user || user.status !== "active" || type !== "query" ||
        (path !== "modules.current" && path !== "modules.canAccessRoute")) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    if (isPlatformOwnerIdentity(user)) {
      if (user.tenantId !== "platform") throw new TRPCError({ code: "FORBIDDEN" });
    } else {
      resolveTenantId(user);
    }
    return next({ ctx: { ...ctx, user } });
  }),
);
export const tenantProcedure = t.procedure.use(requireUser).use(requireTenant);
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
    .use(
      t.middleware(async ({ ctx, next }) => {
        if (!ctx.user) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: UNAUTHED_ERR_MSG,
          });
        }

        const enterpriseAccess = await assertEnterpriseAccess(
          ctx.user,
          moduleCode,
          requiredPermissions,
        );

        return next({
          ctx: {
            ...ctx,
            user: ctx.user,
            enterpriseAccess,
          },
        });
      }),
    );
}

/**
 * Business-data boundary for modules that may receive real records.
 * It combines authenticated server-derived tenancy, the legal-data admission
 * gate, module/permission RBAC, and fail-closed database behavior.
 */
export function admittedEnterpriseProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure
    .use(requireUser)
    .use(requireTenant)
    .use(requireLegalAdmission)
    .use(
      t.middleware(async ({ ctx, next }) => {
        if (!ctx.user) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
        }
        const enterpriseAccess = await assertEnterpriseAccess(
          ctx.user,
          moduleCode,
          requiredPermissions,
        );
        return next({
          ctx: {
            ...ctx,
            user: ctx.user,
            enterpriseAccess,
          },
        });
      }),
    );
}

export const adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
  }),
);

/**
 * Cross-tenant platform administration belongs only to the explicit platform owner.
 * Tenant membership and the tenant-admin role can never satisfy this boundary.
 */
export const platformOwnerProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    const isOwner =
      Boolean(ctx.user) &&
      isPlatformOwnerIdentity({
        id: Number(ctx.user!.id),
        role: ctx.user!.role,
      });
    if (!ctx.user || !isOwner) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "هذا الإجراء مخصص لمالك المنصة",
      });
    }

    return next({ ctx: { ...ctx, user: ctx.user } });
  }),
);

/**
 * Support operators use a dedicated allow-list and do not inherit the owner's
 * control-plane permissions. The platform owner is also a support operator.
 */
export const platformSupportProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    const allowed = Boolean(ctx.user) && isPlatformSupportIdentity({
      id: Number(ctx.user!.id),
      role: ctx.user!.role,
    });
    if (!ctx.user || !allowed) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "هذا الإجراء مخصص لفريق دعم HRB المعتمد",
      });
    }
    return next({ ctx: { ...ctx, user: ctx.user } });
  }),
);

/** Tenant administration remains separate from global platform ownership. */
export function enterpriseAdminProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure.use(
    t.middleware(async ({ ctx, next }) => {
      if (!ctx.user || ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
      }

      const enterpriseAccess = await assertEnterpriseAccess(
        ctx.user,
        moduleCode,
        requiredPermissions,
      );

      return next({
        ctx: {
          ...ctx,
          user: ctx.user,
          enterpriseAccess,
        },
      });
    }),
  );
}
