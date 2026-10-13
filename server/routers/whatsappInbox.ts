import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { listWhatsAppInbox } from "../integrations/whatsappStore";

export const whatsappInboxRouter = router({
  list: admittedEnterpriseProcedure("integrations", "integrations")
    .input(
      z
        .object({
          limit: z.number().int().min(1).max(100).default(50),
        })
        .strict()
        .optional(),
    )
    .query(({ ctx, input }) =>
      listWhatsAppInbox(ctx.tenantId, input?.limit ?? 50),
    ),
});
