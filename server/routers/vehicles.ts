import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { vehicles } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, adminProcedure, router } from "../_core/trpc";

export const vehiclesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(vehicles).where(eq(vehicles.tenantId, tenantId));
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(vehicles).where(and(eq(vehicles.id, input.id), eq(vehicles.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    plateNumber: z.string().min(1),
    vehicleType: z.string().min(1),
    plateType: z.string().optional(),
    make: z.string().optional(),
    model: z.string().optional(),
    year: z.number().optional(),
    color: z.string().optional(),
    vin: z.string().optional(),
    fuelType: z.string().optional(),
    tankCapacityLiters: z.number().optional(),
    maxPayloadKg: z.number().optional(),
    isOwned: z.boolean().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const result = await db.insert(vehicles).values({ ...input, tenantId });
    return { id: result[0].insertId };
  }),

  update: protectedProcedure.input(z.object({
    id: z.number(),
    plateNumber: z.string().optional(),
    vehicleType: z.string().optional(),
    status: z.enum(["active", "maintenance", "inactive", "decommissioned"]).optional(),
    make: z.string().optional(),
    model: z.string().optional(),
    year: z.number().optional(),
    color: z.string().optional(),
    currentLat: z.number().optional(),
    currentLng: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(vehicles).set(data).where(and(eq(vehicles.id, id), eq(vehicles.tenantId, tenantId)));
    return { success: true };
  }),

  delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    await db.update(vehicles).set({ status: "decommissioned" }).where(and(eq(vehicles.id, input.id), eq(vehicles.tenantId, tenantId)));
    return { success: true };
  }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0, maintenance: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({
      status: vehicles.status,
      count: sql<number>`count(*)`,
    }).from(vehicles).where(eq(vehicles.tenantId, tenantId)).groupBy(vehicles.status);
    const total = rows.reduce((s, r) => s + Number(r.count), 0);
    const active = Number(rows.find(r => r.status === "active")?.count ?? 0);
    const maintenance = Number(rows.find(r => r.status === "maintenance")?.count ?? 0);
    return { total, active, maintenance };
  }),
});
