import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { customers } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, adminProcedure, router } from "../_core/trpc";

export const customersRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(customers).where(eq(customers.tenantId, tenantId));
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(customers).where(and(eq(customers.id, input.id), eq(customers.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    name: z.string().min(1),
    commercialRegNo: z.string().optional(),
    vatNumber: z.string().optional(),
    contactName: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    city: z.string().optional(),
    address: z.string().optional(),
    creditLimit: z.number().optional(),
    paymentTermsDays: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const result = await db.insert(customers).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),

  update: protectedProcedure.input(z.object({
    id: z.number(),
    name: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    status: z.enum(["active", "inactive", "blocked"]).optional(),
    creditLimit: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(customers).set(data).where(and(eq(customers.id, id), eq(customers.tenantId, tenantId)));
    return { success: true };
  }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({ count: sql<number>`count(*)` }).from(customers).where(and(eq(customers.tenantId, tenantId), eq(customers.status, "active")));
    const total = Number(rows[0]?.count ?? 0);
    return { total, active: total };
  }),
});
