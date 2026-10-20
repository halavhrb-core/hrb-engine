import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { syntheticCommerceOrderSchema } from "@shared/commerce-order-contract";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import {
  CommerceOrderInboxError,
  listSyntheticCommerceOrders,
  stageSyntheticCommerceOrder,
} from "../commerceOrderInbox";

function translateCommerceError(error: unknown): never {
  if (!(error instanceof CommerceOrderInboxError)) throw error;
  if (error.code === "DATABASE_UNAVAILABLE") {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: error.code,
    });
  }
  if (error.code === "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD") {
    throw new TRPCError({ code: "CONFLICT", message: error.code });
  }
  throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: error.code,
  });
}

export const commerceOrdersRouter = router({
  stageSynthetic: admittedEnterpriseProcedure("integrations", "integrations")
    .input(syntheticCommerceOrderSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        return await stageSyntheticCommerceOrder(
          ctx.tenantId,
          ctx.user.id,
          input,
        );
      } catch (error) {
        return translateCommerceError(error);
      }
    }),

  listSynthetic: admittedEnterpriseProcedure("integrations", "integrations")
    .input(
      z
        .object({
          limit: z.number().int().min(1).max(100).default(50),
        })
        .strict()
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await listSyntheticCommerceOrders(
          ctx.tenantId,
          input?.limit ?? 50,
        );
      } catch (error) {
        return translateCommerceError(error);
      }
    }),
});
