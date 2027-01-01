import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import type { TrpcContext } from "../_core/context";
import { isActivePlatformObserverOwner } from "../auth/platformOwner";
import { inspectPlatform, readObserverOverview } from "../services/platformObserver";

function requireOwner(ctx: Pick<TrpcContext, "user">) {
  if (!isActivePlatformObserverOwner(ctx.user))
    throw new TRPCError({ code: "FORBIDDEN", message: "Owner platform scope required" });
}

export const platformObserverRouter = router({
  overview: platformOwnerProcedure.query(({ ctx }) => {
    requireOwner(ctx);
    return readObserverOverview();
  }),
  inspect: platformOwnerProcedure
    .input(z.object({ scope: z.enum(["accounting", "settings", "microsoft", "ai", "voice", "media", "deployment", "all"]) }))
    .mutation(({ ctx, input }) => {
      requireOwner(ctx);
      return inspectPlatform(input.scope);
    }),
});
