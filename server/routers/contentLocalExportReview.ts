import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import {
  recordContentLocalExportReview,
  readContentLocalExportReview,
} from "../services/contentLocalExportReviewStore";

const SHA256 = /^[a-f0-9]{64}$/;
const tenantId = z.string().min(1).max(64).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);
const identity = z.object({ tenantId, jobId: z.string().uuid() });

function serviceError(error: unknown): never {
  const message = error instanceof Error ? error.message : "CONTENT_LOCAL_EXPORT_REVIEW_FAILED";
  if (message.endsWith("_JOB_NOT_FOUND")) throw new TRPCError({ code: "NOT_FOUND", message });
  if (message.endsWith("_CONFLICT")) throw new TRPCError({ code: "CONFLICT", message });
  if (message.endsWith("_JOB_NOT_READY")) throw new TRPCError({ code: "PRECONDITION_FAILED", message });
  if (message.endsWith("_DATABASE_UNAVAILABLE")) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message });
  if (message.endsWith("_INVALID")) throw new TRPCError({ code: "BAD_REQUEST", message });
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "CONTENT_LOCAL_EXPORT_REVIEW_FAILED" });
}

export const contentLocalExportReviewRouter = router({
  decide: platformOwnerProcedure.input(identity.extend({
    packageRequestSha256: z.string().regex(SHA256),
    videoSha256: z.string().regex(SHA256),
    localReviewReceiptSha256: z.string().regex(SHA256),
    decision: z.enum(["APPROVE_LOCAL_EXPORT", "REQUEST_CHANGES", "REJECT"]),
    reasonCode: z.enum([
      "CONTENT_RIGHTS_VERIFIED",
      "COPY_CHANGE_REQUIRED",
      "VISUAL_CHANGE_REQUIRED",
      "PRODUCT_DATA_CHANGE_REQUIRED",
      "RIGHTS_EVIDENCE_CHANGE_REQUIRED",
      "RIGHTS_NOT_AUTHORIZED",
      "POLICY_RESTRICTED",
      "PRODUCT_NOT_ELIGIBLE",
    ]),
  })).mutation(async ({ ctx, input }) => {
    try {
      return await recordContentLocalExportReview({ ...input, actorId: String(ctx.user.id) });
    } catch (error) {
      serviceError(error);
    }
  }),
  read: platformOwnerProcedure.input(identity).query(async ({ input }) => {
    try {
      return await readContentLocalExportReview(input);
    } catch (error) {
      serviceError(error);
    }
  }),
});
