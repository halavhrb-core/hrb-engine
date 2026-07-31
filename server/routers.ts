import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import {
  getDashboardStats, getShipments, getShipmentById,
  getVehicles, getCustomers, getCustomerById,
  getEmployees, getSpareParts, getInvoices, getTrips
} from "./db";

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

  dashboard: router({
    stats: publicProcedure.query(async () => {
      return await getDashboardStats();
    }),
  }),

  shipments: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
        status: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getShipments(input.page, input.limit, input.search, input.status);
      }),
    byId: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return await getShipmentById(input.id);
      }),
  }),

  vehicles: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
        status: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getVehicles(input.page, input.limit, input.search, input.status);
      }),
  }),

  customers: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getCustomers(input.page, input.limit, input.search);
      }),
    byId: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return await getCustomerById(input.id);
      }),
  }),

  employees: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
        role: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getEmployees(input.page, input.limit, input.search, input.role);
      }),
  }),

  spareParts: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getSpareParts(input.page, input.limit, input.search);
      }),
  }),

  invoices: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
        search: z.string().default(''),
        status: z.string().default(''),
      }))
      .query(async ({ input }) => {
        return await getInvoices(input.page, input.limit, input.search, input.status);
      }),
  }),

  trips: router({
    list: publicProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().default(20),
      }))
      .query(async ({ input }) => {
        return await getTrips(input.page, input.limit);
      }),
  }),
});

export type AppRouter = typeof appRouter;
