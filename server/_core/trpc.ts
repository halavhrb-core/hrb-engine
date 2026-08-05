import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { generateCorrelationId } from "./errorHandler";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cid = generateCorrelationId();
    // تسجيل التفاصيل في الخادم
    const hasSql = /select|insert|update|delete|from|where|table|column|relation|pg_/i.test(error.message ?? '');
    if (hasSql) {
      console.error(`[HRB DB Error] cid=${cid}`, error.message?.substring(0, 200));
    }
    return {
      ...shape,
      // إخفاء stack trace من الـ response
      data: {
        ...shape.data,
        stack: undefined,
        // إخفاء SQL خام من رسالة الخطأ
        message: hasSql ? `خطأ في قاعدة البيانات [${cid}]` : shape.message,
      },
    };
  },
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

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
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
