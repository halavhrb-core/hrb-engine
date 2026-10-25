import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  SECTOR_GUIDANCE_IDS,
  GUIDANCE_ATTEMPT_FILTERS,
  GUIDANCE_ERROR_CODES,
  GUIDANCE_STOP_REASONS,
  sectorGuidanceCatalog,
} from "../../shared/sector-guidance";
import { admittedTenantProcedure, router, tenantProcedure } from "../_core/trpc";
import {
  completeSectorGuidanceAttempt,
  abandonSectorGuidanceAttempt,
  getSectorGuidanceAttempt,
  recordSectorGuidanceError,
  resumeSectorGuidanceAttempt,
  startSectorGuidanceAttempt,
  listRecentSectorGuidanceAttempts,
} from "../services/sectorGuidanceStore";

const reference = z.string().trim().min(3).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_.:@/-]+$/);
const guidanceId = z.enum(SECTOR_GUIDANCE_IDS);

function serviceError(error: unknown): never {
  const message = error instanceof Error ? error.message : "SECTOR_GUIDANCE_FAILED";
  const code = message.includes("NOT_FOUND") ? "NOT_FOUND"
    : message.includes("FORBIDDEN") ? "FORBIDDEN"
      : message.includes("CONFLICT") || message.includes("ALREADY_COMPLETED") ? "CONFLICT"
        : message.includes("ABANDONED") || message.includes("MISMATCH") ? "PRECONDITION_FAILED"
          : "BAD_REQUEST";
  throw new TRPCError({ code, message });
}

export const sectorGuidanceRouter = router({
  catalog: tenantProcedure.query(() => ({
    guidance: sectorGuidanceCatalog(),
    measuredFields: ["completed", "abandoned", "durationMs", "errorCount", "resumeCount", "resumeSucceeded"],
    externalConnectionsEnabled: false as const,
    videosProduced: false as const,
  })),

  start: admittedTenantProcedure.input(z.object({
    guidanceId,
    taskCode: reference,
    idempotencyKey: reference,
  })).mutation(async ({ ctx, input }) => {
    try {
      return await startSectorGuidanceAttempt({
        tenantId: ctx.tenantId,
        actorOpenId: ctx.user.openId,
        ...input,
      });
    } catch (error) { serviceError(error); }
  }),

  resume: admittedTenantProcedure.input(z.object({
    attemptId: z.string().uuid(),
    operationKey: reference,
  })).mutation(async ({ ctx, input }) => {
    try {
      return await resumeSectorGuidanceAttempt({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),

  recordError: admittedTenantProcedure.input(z.object({
    attemptId: z.string().uuid(),
    operationKey: reference,
    errorCode: z.enum(GUIDANCE_ERROR_CODES),
  })).mutation(async ({ ctx, input }) => {
    try {
      return await recordSectorGuidanceError({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),

  complete: admittedTenantProcedure.input(z.object({
    attemptId: z.string().uuid(),
    operationKey: reference,
  })).mutation(async ({ ctx, input }) => {
    try {
      return await completeSectorGuidanceAttempt({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),

  abandon: admittedTenantProcedure.input(z.object({
    attemptId: z.string().uuid(),
    operationKey: reference,
    reasonCode: z.enum(GUIDANCE_STOP_REASONS),
  })).mutation(async ({ ctx, input }) => {
    try {
      return await abandonSectorGuidanceAttempt({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),

  recent: admittedTenantProcedure.input(z.object({
    limit: z.number().int().min(1).max(20).default(10),
    filterState: z.enum(GUIDANCE_ATTEMPT_FILTERS).default("ALL"),
    snapshotAt: z.string().datetime().optional(),
    beforeUpdatedAt: z.string().datetime().optional(),
    beforeAttemptId: z.string().uuid().optional(),
  }).superRefine((input, ctx) => {
    const cursorFields = [input.snapshotAt, input.beforeUpdatedAt, input.beforeAttemptId]
      .filter(value => value !== undefined).length;
    if (cursorFields !== 0 && cursorFields !== 3) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "SECTOR_GUIDANCE_LIST_CURSOR_INCOMPLETE" });
    }
  })).query(async ({ ctx, input }) => {
    try {
      return await listRecentSectorGuidanceAttempts({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),

  readback: admittedTenantProcedure.input(z.object({
    attemptId: z.string().uuid(),
  })).query(async ({ ctx, input }) => {
    try {
      return await getSectorGuidanceAttempt({ tenantId: ctx.tenantId, actorOpenId: ctx.user.openId, ...input });
    } catch (error) { serviceError(error); }
  }),
});
