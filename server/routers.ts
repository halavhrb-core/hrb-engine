import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { vehiclesRouter } from "./routers/vehicles";
import { driversRouter } from "./routers/drivers";
import { customersRouter } from "./routers/customers";
import { shipmentsRouter } from "./routers/shipments";
import { tripsRouter } from "./routers/trips";
import { locationsRouter } from "./routers/locations";
import { dashboardRouter } from "./routers/dashboard";
import { accountingRouter } from "./routers/accounting";
import { aiOrchestratorRouter } from "./routers/aiOrchestrator";
import { organizationsRouter } from "./routers/organizations";
import { approvalsRouter } from "./routers/approvals";
import { insuranceClaimsRouter } from "./routers/insuranceClaims";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  vehicles: vehiclesRouter,
  drivers: driversRouter,
  customers: customersRouter,
  shipments: shipmentsRouter,
  trips: tripsRouter,
  locations: locationsRouter,
  dashboard: dashboardRouter,
  accounting: accountingRouter,
  aiOrchestrator: aiOrchestratorRouter,
  organizations: organizationsRouter,
  approvals: approvalsRouter,
  insuranceClaims: insuranceClaimsRouter,
});

export type AppRouter = typeof appRouter;
