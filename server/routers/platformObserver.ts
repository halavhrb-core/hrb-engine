import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { protectedProcedure, router } from "../_core/trpc";
import { inspectPlatform, readObserverOverview } from "../services/platformObserver";

function requireOwner(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || !isPlatformOwnerIdentity(ctx.user))
    throw new TRPCError({ code: "FORBIDDEN", message: "Platform owner access required" });
}

export const platformObserverRouter = router({
  overview: protectedProcedure.query(({ ctx }) => {
    requireOwner(ctx);
    return readObserverOverview();
  }),
  inspect: protectedProcedure
    .input(z.object({ scope: z.enum(["accounting", "settings", "microsoft", "ai", "voice", "media", "deployment", "all"]) }))
    .mutation(({ ctx, input }) => {
      requireOwner(ctx);
      return inspectPlatform(input.scope);
    }),
});
