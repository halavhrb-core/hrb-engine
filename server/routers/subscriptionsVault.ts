import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  VAULT_SPEND_ACTIONS,
} from "../../shared/subscriptions-vault";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { UnauthorizedSpendAttempt, executeSubscriptionAction, quoteSubscriptionAction, signHumanSpendJws } from "../services/subscriptions-vault/spendGate";
import { findQuote } from "../services/subscriptions-vault/store";
import { getVaultSnapshot, refreshVault } from "../services/subscriptions-vault/vaultService";

const actionSchema = z.enum(VAULT_SPEND_ACTIONS);

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  }
  return db;
}

function spendError(error: unknown): never {
  if (error instanceof UnauthorizedSpendAttempt) {
    throw new TRPCError({ code: "FORBIDDEN", message: "UNAUTHORIZED_SPEND_ATTEMPT" });
  }
  throw error;
}

export const subscriptionsVaultRouter = router({
  snapshot: platformOwnerProcedure.query(async () => {
    const db = await requireDb();
    return getVaultSnapshot(db);
  }),

  refresh: platformOwnerProcedure.mutation(async () => {
    const db = await requireDb();
    return refreshVault(db);
  }),

  quote: platformOwnerProcedure.input(z.object({
    idempotencyKey: z.string().trim().min(8).max(128),
    itemId: z.string().uuid(),
    actionType: actionSchema,
    quotedAmountMinor: z.number().int().nonnegative(),
    maxAllowedMinor: z.number().int().nonnegative(),
    currency: z.string().trim().regex(/^[A-Z]{3}$/),
  })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    try {
      return await quoteSubscriptionAction(db, {
        ...input,
        approvedBy: String(ctx.user.id),
      });
    } catch (error) {
      spendError(error);
    }
  }),

  authorize: platformOwnerProcedure.input(z.object({
    idempotencyKey: z.string().trim().min(8).max(128),
  })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    try {
      const quote = await findQuote(db, input.idempotencyKey);
      if (!quote || quote.status !== "QUOTED") {
        throw new UnauthorizedSpendAttempt("QUOTE_NOT_OPEN");
      }
      const token = await signHumanSpendJws({
        idempotencyKey: quote.idempotencyKey,
        itemId: quote.itemId,
        actionType: quote.actionType as z.infer<typeof actionSchema>,
        maxAllowedMinor: quote.maxAllowedMinor,
        approvedBy: String(ctx.user.id),
      });
      return { token, maxAllowedMinor: quote.maxAllowedMinor, expiresInSeconds: 300 };
    } catch (error) {
      spendError(error);
    }
  }),

  execute: platformOwnerProcedure.input(z.object({
    idempotencyKey: z.string().trim().min(8).max(128),
    token: z.string().min(1),
    amountMinor: z.number().int().nonnegative(),
  })).mutation(async ({ input }) => {
    const db = await requireDb();
    try {
      return await executeSubscriptionAction(db, input);
    } catch (error) {
      spendError(error);
    }
  }),
});
