import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";
import { assertLegalDataAdmission, LEGAL_DATA_GATE_NAME_AR } from "./legalDataAdmission";
import { resolveTenantId } from "./tenant";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cid = generateCorrelationId();
    const hasSql = /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(error.message ?? "");
    if (hasSql) console.error(`[HRB DB Error] cid=${cid}`, error.message?.substring(0, 200));
    return { ...shape, message: hasSql ? `خطأ في قاعدة البيانات [${cid}]` : shape.message, data: { ...shape.data, stack: undefined } };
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

// Legacy business routers stay fail-closed until each is rebuilt with a verified
// server-side tenant context. Inventory was removed from this list only after its
// router was replaced by admittedTenantProcedure operations that filter every
// read/write by ctx.tenantId and require the legal-data admission gate.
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
  // non-null. Passing `opts.ctx` through unchanged discards that narrowing, so
  // every handler on this procedure sees `user` as possibly null and must
  // re-check what the chain has already guaranteed. Two handlers reaching for
  // `ctx.user.openId` fail typecheck because of it, and typecheck is a gate the
  // canonical deploy runs before it will publish anything.
  if (!opts.ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user, tenantId } });
});

export const protectedProcedure = t.procedure.use(requireUser).use(requireTenant);
export const tenantProcedure = t.procedure.use(requireUser).use(requireTenant);
export const admittedTenantProcedure = t.procedure.use(requireUser).use(requireTenant).use(requireLegalAdmission);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    if (!opts.ctx.user || opts.ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return opts.next({ ctx: { ...opts.ctx, user: opts.ctx.user } });
  }),
);
