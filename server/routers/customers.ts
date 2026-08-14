import { resolveTenantId } from "./_helpers";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { customers } from "../../drizzle/schema";
import { getDb } from "../db";
import { enterpriseProcedure, router } from "../_core/trpc";

const crmProcedure = enterpriseProcedure("crm", "crm");
const logisticsProcedure = enterpriseProcedure("logistics", "fleet");

export const customersRouter = router({
  list: crmProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(customers).where(eq(customers.tenantId, tenantId));
  }),

  /** Minimal active-customer projection used by shipment creation. */
  shipmentOptions: logisticsProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.status, "active")));
  }),

  get: crmProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, input.id), eq(customers.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: crmProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      commercialRegNo: z.string().trim().max(20).optional(),
      vatNumber: z.string().trim().max(20).optional(),
      contactName: z.string().trim().max(255).optional(),
      phone: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(320).optional(),
      city: z.string().trim().max(100).optional(),
      address: z.string().trim().max(2_000).optional(),
      creditLimit: z.number().nonnegative().optional(),
      paymentTermsDays: z.number().int().min(0).max(3650).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      // insertId is a MySQL result property; PostgreSQL returns the row.
      const inserted = await db
        .insert(customers)
        .values({ ...input, tenantId })
        .returning({ id: customers.id });
      const id = inserted[0]?.id;
      if (!id) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء العميل",
        });
      }
      return { id };
    }),

  update: crmProcedure
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(255).optional(),
      phone: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(320).optional(),
      status: z.enum(["active", "inactive", "blocked"]).optional(),
      creditLimit: z.number().nonnegative().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const { id, ...data } = input;
      await db
        .update(customers)
        .set(data)
        .where(and(eq(customers.id, id), eq(customers.tenantId, tenantId)));
      return { success: true };
    }),

  stats: crmProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const [totalRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    const [activeRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.status, "active")));
    return {
      total: Number(totalRow?.count ?? 0),
      active: Number(activeRow?.count ?? 0),
    };
  }),
});
