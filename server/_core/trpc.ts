import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import type { ModuleCode } from "@shared/enterprise-modules";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";
import { assertLegalDataAdmission, LEGAL_DATA_GATE_NAME_AR } from "./legalDataAdmission";
import { resolveTenantId } from "./tenant";
import { isPlatformOwnerIdentity, parsePlatformOwnerUserIds } from "../auth/platformOwner";

/**
 * CANONICAL UNIFICATION — the server API boundary.
 *
 * Two branches each carried half of this boundary, and neither half is optional:
 *
 *   from main   : enterpriseProcedure / enterpriseAdminProcedure /
 *                 platformOwnerProcedure — module + RBAC enforcement at the API
 *                 rather than in the sidebar.
 *   from phase3 : errorFormatter (SQL-leak suppression + correlation id),
 *                 openProcedure + OPEN_PATHS (pre-login Microsoft readiness),
 *                 requireTenant / requireLegalAdmission (tenant resolution and
 *                 the legal-data admission gate), fail-closed legacy routes.
 *
 * Resolving this file in favour of either side would either reintroduce the
 * login defect reported from the field or delete tenant isolation. Both layers
 * are therefore preserved as a superset, and enterpriseProcedure is chained onto
 * tenant resolution so module access and isolation are enforced together.
 */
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

/**
 * Truly unauthenticated entry points. `msOAuth.getLoginUrl` must stay reachable
 * here: gating Microsoft readiness behind the very session it is meant to create
 * was the root cause of the reported login failure.
 */
export const openProcedure = t.procedure;

const OPEN_PATHS = new Set([
  "system.health",
  "system.subscriptionPolicy",
  "system.legalPolicy",
  "auth.me",
  "auth.logout",
  "msOAuth.getLoginUrl",
]);

// Legacy business routers stay fail-closed until each is rebuilt with a verified
// server-side tenant context. A router leaves this list only after its reads and
// writes are filtered by ctx.tenantId and covered by cross-tenant tests.
const REAL_DATA_PATH_PREFIXES = [
  "dashboard.",
  "shipments.",
  "vehicles.",
  "drivers.",
  "customers.",
  "employees.",
  "spareParts.",
  "invoices.",
  "trips.",
  "accounting.",
  "chartOfAccounts.",
  "hr.",
  "projects.",
  "appModules.",
  "integrations.",
  "aiProviders.",
  "aiOrchestrator.",
  "apiKeys.",
];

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
  // Forward the narrowed user that requireUser and requireTenant already proved
  // non-null. Passing `opts.ctx` through unchanged discards that narrowing and
  // forces every handler to re-check what the chain already guaranteed.
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

export const protectedProcedure = t.procedure.use(requireUser).use(requireTenant);
export const tenantProcedure = t.procedure.use(requireUser).use(requireTenant);
export const admittedTenantProcedure = t.procedure
  .use(requireUser)
  .use(requireTenant)
  .use(requireLegalAdmission);

/**
 * Creates a server-enforced procedure for a tenant module and one-or-more RBAC
 * permissions. This is the authoritative API boundary; hiding a page in the
 * sidebar is not authorization.
 */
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
  t.middleware(async opts => {
    if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
  }),
);

/**
 * Cross-tenant platform administration is intentionally stricter than tenant
 * admin. The legacy owner identity is the only account allowed to enumerate or
 * modify tenants until a dedicated immutable platformOwner claim is migrated
 * into the user model.
 */
export const platformOwnerProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    // Ownership is an explicit server-controlled allow-list, never inferred from
    // a tenant name a client could influence. When PLATFORM_OWNER_USER_IDS is
    // configured it is authoritative; the legacy tenant check remains only as a
    // fallback so existing deployments keep working until the env var is set.
    const ownerIds = parsePlatformOwnerUserIds(process.env.PLATFORM_OWNER_USER_IDS);
    const isOwner = ctx.user !== null
      && ctx.user !== undefined
      && (ownerIds.size > 0
        ? isPlatformOwnerIdentity({ id: Number(ctx.user.id), role: ctx.user.role ?? "" })
        : ctx.user.role === "admin" && ctx.user.tenantId?.trim() === "default");
    if (!ctx.user || !isOwner) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "هذا الإجراء مخصص لمالك المنصة",
      });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/** Platform-admin operation that must also respect the current tenant package boundary. */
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
