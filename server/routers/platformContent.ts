import { platformOwnerProcedure, router } from "../_core/trpc";
import { proofreadInput, mediaInput, proofreadLocal, prepareMediaLocal } from "../services/localContentTools";

// HRB's own manually supplied content. No tenant lookup, customer records,
// provider credentials or external publishing authority is inherited here.
export const platformContentRouter = router({
  proofread: platformOwnerProcedure.input(proofreadInput).mutation(({ctx,input}) =>
    proofreadLocal({tenantId:"platform",user:ctx.user},input)),
  prepareMedia: platformOwnerProcedure.input(mediaInput).mutation(({ctx,input}) =>
    prepareMediaLocal({tenantId:"platform",user:ctx.user},input)),
});
