import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { inspectPlatform, readObserverOverview } from "../services/platformObserver";

function requireOwner(ctx: { user: { role?: string } | null | undefined }) {
  if (!ctx.user?.role || !["owner", "admin", "super_admin"].includes(ctx.user.role))
    throw new TRPCError({ code: "FORBIDDEN", message: "Owner access required" });
}
export const platformObserverRouter = router({
  overview: protectedProcedure.query(({ ctx }) => { requireOwner(ctx); return readObserverOverview(); }),
  inspect: protectedProcedure.input(z.object({ scope: z.enum(["accounting", "settings", "microsoft", "ai", "voice", "media", "deployment", "all"]) }))
    .mutation(({ ctx, input }) => { requireOwner(ctx); return inspectPlatform(input.scope); }),
});
