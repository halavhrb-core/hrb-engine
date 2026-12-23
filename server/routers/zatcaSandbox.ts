import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { runSandboxSample, sandboxAvailable } from "../integrations/zatcaSandboxWorkflow.mjs";

const accounting = admittedEnterpriseProcedure("accounting", "accounting");

export const zatcaSandboxRouter = router({
  available: accounting.query(({ ctx }) => sandboxAvailable(ctx.tenantId)),
  submit: accounting.input(z.enum(["reporting", "clearance"])).mutation(async ({ ctx, input }) => {
    if (!ctx.tenantId || !sandboxAvailable(ctx.tenantId)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "التجربة غير مفعلة لهذه المنشأة" });
    }
    try {
      return await runSandboxSample(input, ctx.tenantId);
    } catch (error) {
      const message = error instanceof Error && /^[\u0600-\u06FF]/.test(error.message)
        ? error.message : "تعذر إكمال التجربة. تحقق من اتصال الخادم وإعدادات أداة الهيئة";
      throw new TRPCError({ code: "PRECONDITION_FAILED", message });
    }
  })
});
