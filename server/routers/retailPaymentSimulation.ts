import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { tenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { PAYMENT_SIMULATION_RESULTS } from "../../shared/retail-payment-simulation";
import { assertIsolatedPaymentSimulationRuntime } from "../../shared/payment-simulation-runtime";
import {
  createOrResumePaymentSimulationAttempt,
  getPaymentSimulationReadback,
  issuePaymentSimulationReceipt,
  listRecentPaymentSimulationAttempts,
  recordPaymentSimulationResult,
} from "../services/retailPaymentSimulationStore";

async function requireSimulationActor(
  ctx: { tenantId: string; user: { openId: string; role?: string; tenantRole?: string | null } },
  terminalId: string,
) {
  const role = ctx.user.tenantRole?.trim().toLowerCase();
  if (ctx.user.role === "admin" && ["owner", "business_owner"].includes(role || "")) return;
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  const scope = await db.execute(sql`
    SELECT scope_id FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId}
      AND role_key='CASHIER_BUYER' AND status='ACTIVE'
      AND cash_drawer_ref=${terminalId}
      AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
    LIMIT 1
  `);
  if (!scope.rows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "PAYMENT_SIMULATION_SCOPE_FORBIDDEN" });
}

function serviceError(error: unknown): never {
  const message = error instanceof Error ? error.message : "PAYMENT_SIMULATION_FAILED";
  const code = message.includes("NOT_FOUND") ? "NOT_FOUND"
    : message.includes("CONFLICT") || message.includes("ALREADY_COMPLETED") ? "CONFLICT"
      : message.includes("UNKNOWN") || message.includes("NOT_APPROVED") || message.includes("TERMINAL_STATE") ? "PRECONDITION_FAILED"
        : "BAD_REQUEST";
  throw new TRPCError({ code, message });
}

const isolatedSimulationProcedure = tenantProcedure.use(async ({ ctx, next }) => {
  try {
    assertIsolatedPaymentSimulationRuntime({
      nodeEnv: process.env.NODE_ENV,
      simulationEnv: process.env.HRB_PAYMENT_SIMULATION_ENV,
      databaseUrl: process.env.DATABASE_URL,
      configuredTenantId: process.env.HRB_PAYMENT_SIMULATION_TENANT_ID,
      configuredActorOpenId: process.env.HRB_PAYMENT_SIMULATION_ACTOR_OPEN_ID,
      requestTenantId: ctx.tenantId,
      requestActorOpenId: ctx.user.openId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PAYMENT_SIMULATION_RUNTIME_DENIED";
    throw new TRPCError({
      code: message.endsWith("FORBIDDEN") ? "FORBIDDEN" : "PRECONDITION_FAILED",
      message,
    });
  }
  return next({ ctx });
});

const reference = z.string().trim().min(3).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_.:@/-]+$/);
const simulationMode = z.literal("SIMULATION");

export const retailPaymentSimulationRouter = router({
  start: isolatedSimulationProcedure.input(z.object({
    mode: simulationMode,
    orderId: reference,
    terminalId: reference,
    idempotencyKey: reference,
    amountMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    currency: z.string().regex(/^[A-Z]{3}$/).default("SAR"),
  })).mutation(async ({ ctx, input }) => {
    await requireSimulationActor(ctx, input.terminalId);
    try {
      return await createOrResumePaymentSimulationAttempt({ tenantId: ctx.tenantId, ...input });
    } catch (error) { serviceError(error); }
  }),

  recordResult: isolatedSimulationProcedure.input(z.object({
    mode: simulationMode,
    paymentAttemptId: z.string().uuid(),
    terminalId: reference,
    callbackKey: reference,
    result: z.enum(PAYMENT_SIMULATION_RESULTS),
  })).mutation(async ({ ctx, input }) => {
    await requireSimulationActor(ctx, input.terminalId);
    try {
      const current = await getPaymentSimulationReadback({ tenantId: ctx.tenantId, paymentAttemptId: input.paymentAttemptId });
      if (current.attempt.terminal_id !== input.terminalId) throw new Error("PAYMENT_SIMULATION_TERMINAL_CONFLICT");
      return await recordPaymentSimulationResult({ tenantId: ctx.tenantId, ...input });
    } catch (error) { serviceError(error); }
  }),

  issueReceipt: isolatedSimulationProcedure.input(z.object({
    mode: simulationMode,
    paymentAttemptId: z.string().uuid(),
    terminalId: reference,
  })).mutation(async ({ ctx, input }) => {
    await requireSimulationActor(ctx, input.terminalId);
    try {
      const current = await getPaymentSimulationReadback({ tenantId: ctx.tenantId, paymentAttemptId: input.paymentAttemptId });
      if (current.attempt.terminal_id !== input.terminalId) throw new Error("PAYMENT_SIMULATION_TERMINAL_CONFLICT");
      return await issuePaymentSimulationReceipt({ tenantId: ctx.tenantId, paymentAttemptId: input.paymentAttemptId });
    } catch (error) { serviceError(error); }
  }),

  readback: isolatedSimulationProcedure.input(z.object({
    mode: simulationMode,
    paymentAttemptId: z.string().uuid(),
    terminalId: reference,
  })).query(async ({ ctx, input }) => {
    await requireSimulationActor(ctx, input.terminalId);
    try {
      const current = await getPaymentSimulationReadback({ tenantId: ctx.tenantId, paymentAttemptId: input.paymentAttemptId });
      if (current.attempt.terminal_id !== input.terminalId) throw new Error("PAYMENT_SIMULATION_TERMINAL_CONFLICT");
      return current;
    } catch (error) { serviceError(error); }
  }),

  listRecent: isolatedSimulationProcedure.input(z.object({
    mode: simulationMode,
    terminalId: reference,
    limit: z.number().int().min(1).max(50).default(20),
    beforeCreatedAt: z.string().datetime().optional(),
    beforePaymentAttemptId: z.string().uuid().optional(),
  }).superRefine((input, ctx) => {
    if ((input.beforeCreatedAt === undefined) !== (input.beforePaymentAttemptId === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "PAYMENT_SIMULATION_LIST_CURSOR_INCOMPLETE" });
    }
  })).query(async ({ ctx, input }) => {
    await requireSimulationActor(ctx, input.terminalId);
    try {
      return await listRecentPaymentSimulationAttempts({ tenantId: ctx.tenantId, ...input });
    } catch (error) { serviceError(error); }
  }),
});
