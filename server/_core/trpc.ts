import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import type { ModuleCode } from "@shared/enterprise-modules";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

/**
 * Creates a server-enforced procedure for a tenant module and one-or-more RBAC permissions.
 * This is the authoritative API boundary; hiding a page in the sidebar is not authorization.
 */
export function enterpriseProcedure(
  moduleCode: ModuleCode,
  requiredPermissions: string | readonly string[],
) {
  return t.procedure.use(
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
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/**
 * Cross-tenant platform administration is intentionally stricter than tenant admin.
 * The legacy owner identity is the only account allowed to enumerate or modify tenants
 * until a dedicated immutable platformOwner claim is migrated into the user model.
 */
export const platformOwnerProcedure = t.procedure.use(
  t.middleware(async ({ ctx, next }) => {
    if (
      !ctx.user
      || ctx.user.role !== "admin"
      || ctx.user.tenantId?.trim() !== "default"
    ) {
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
