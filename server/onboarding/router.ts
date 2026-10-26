import { router, publicProcedure } from "../_core/trpc";
import { businessOnboardingRouter } from "../routers/businessOnboarding";
import { inventoryRouter } from "../routers/inventory";
import { terminateBrowserSession } from "../auth/browserSession";

// A separate router, not a filtered mount of the full appRouter. Only the
// explicit approved-draft inventory consumer is imported; movements, accounting
// and every other daily procedure remain outside this entry point.
const setup = businessOnboardingRouter._def.procedures;
const inventory = inventoryRouter._def.procedures;
export const onboardingRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user ? {
      name: ctx.user.name, email: ctx.user.email, tenantId: ctx.user.tenantId,
    } : null),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const termination = await terminateBrowserSession(ctx.req, ctx.res);
      return {
        success: !termination.retryRequired,
        localLogout: termination.localCookiesCleared,
        serverRefreshRevocation: termination.serverRefreshRevocation,
        retryRequired: termination.retryRequired,
      };
    }),
  }),
  msOAuth: router({
    getLoginUrl: publicProcedure.query(() => ({
      enabled: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
      url: "/api/auth/oauth/microsoft",
    })),
  }),
  inventory: router({
    createItemFromApprovedPrefill: inventory.createItemFromApprovedPrefill,
  }),
  businessOnboarding: router({
    entryPolicy: setup.entryPolicy,
    journey: setup.journey,
    submitBusinessIdentity: setup.submitBusinessIdentity,
    requestBusinessPrefill: setup.requestBusinessPrefill,
    getPrefillReceipt: setup.getPrefillReceipt,
    listPrefillReviewQueue: setup.listPrefillReviewQueue,
    reviewPrefillItemDraft: setup.reviewPrefillItemDraft,
    listRoleTemplates: setup.listRoleTemplates,
    seedRoleTemplates: setup.seedRoleTemplates,
    listSourceMirrors: setup.listSourceMirrors,
    registerSourceMirror: setup.registerSourceMirror,
  }),
});
export type OnboardingRouter = typeof onboardingRouter;
