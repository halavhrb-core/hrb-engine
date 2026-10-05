import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { DEVELOPMENT_SERVICES, getDevelopmentService } from "../services/developmentServices";

export const serviceDevelopmentRouter = router({
  list: platformOwnerProcedure.query(() => ({
    visibility: "PLATFORM_OWNER_ONLY" as const,
    publication: "BLOCKED_UNTIL_VERIFIED_RELEASE" as const,
    services: DEVELOPMENT_SERVICES,
  })),
  detail: platformOwnerProcedure.input(z.object({ id: z.string().min(1).max(80) })).query(({ input }) => {
    const service = getDevelopmentService(input.id);
    if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "الخدمة غير موجودة" });
    return service;
  }),
});
