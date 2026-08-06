import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";
import { resolveTenantId } from "./tenant";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cid = generateCorrelationId();
    const hasSql = /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(error.message ?? "");
    if (hasSql) {
      console.error(`[HRB DB Error] cid=${cid}`, error.message?.substring(0, 200));
    }
    return {
      ...shape,
      message: hasSql ? `خطأ في قاعدة البيانات [${cid}]` : shape.message,
      data: {
        ...shape.data,
        stack: undefined,
      },
    };
  },
});

export const router = t.router;
export const openProcedure = t.procedure;

const OPEN_PATHS = new Set(["system.health", "auth.me", "auth.logout"]);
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
  "inventory.",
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
    message: "بوابة البيانات الحقيقية مغلقة مؤقتاً حتى اكتمال عزل الاستعلامات واختبارات المستأجرين",
  });
}

/**
 * Legacy routes that still import `publicProcedure` are no longer public.
 * Business-data routes are compiled closed until their SQL is tenant-scoped
 * and the isolation revision is explicitly advanced in a later verified commit.
 */
const publicPolicy = t.middleware(async opts => {
  const path = opts.path ?? "";
  if (OPEN_PATHS.has(path)) return opts.next();

  if (!opts.ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  assertLegacyBusinessRouteClosed(path, opts.ctx.user);

  return opts.next({
    ctx: {
      ...opts.ctx,
      user: opts.ctx.user,
    },
  });
});

export const publicProcedure = t.procedure.use(publicPolicy);

const requireUser = t.middleware(async opts => {
  if (!opts.ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  assertLegacyBusinessRouteClosed(opts.path ?? "", opts.ctx.user);

  return opts.next({
    ctx: {
      ...opts.ctx,
      user: opts.ctx.user,
    },
  });
});

const requireTenant = t.middleware(async opts => {
  if (!opts.ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  const tenantId = resolveTenantId(opts.ctx.user);
  return opts.next({
    ctx: {
      ...opts.ctx,
      user: opts.ctx.user,
      tenantId,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser).use(requireTenant);
export const tenantProcedure = t.procedure.use(requireUser).use(requireTenant);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return opts.next({
      ctx: {
        ...opts.ctx,
        user: opts.ctx.user,
      },
    });
  }),
);
