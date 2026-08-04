import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { drivers } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, adminProcedure, router } from "../_core/trpc";

export const driversRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(drivers).where(eq(drivers.tenantId, tenantId));
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(drivers).where(and(eq(drivers.id, input.id), eq(drivers.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    name: z.string().min(1),
    phone: z.string().min(1),
    nationalId: z.string().optional(),
    email: z.string().optional(),
    licenseType: z.string().optional(),
    licenseNumber: z.string().optional(),
    assignedVehicleId: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const [result] = await db.insert(drivers).values({ ...input, tenantId }).returning({ id: drivers.id });
    return { id: result?.id };
  }),

  update: protectedProcedure.input(z.object({
    id: z.number(),
    name: z.string().optional(),
    phone: z.string().optional(),
    status: z.enum(["available", "on_trip", "off_duty", "suspended"]).optional(),
    assignedVehicleId: z.number().nullable().optional(),
    currentLat: z.number().optional(),
    currentLng: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const { id, ...data } = input;
    await db.update(drivers).set(data).where(and(eq(drivers.id, id), eq(drivers.tenantId, tenantId)));
    return { success: true };
  }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, available: 0, onTrip: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({
      status: drivers.status,
      count: sql<number>`count(*)`,
    }).from(drivers).where(eq(drivers.tenantId, tenantId)).groupBy(drivers.status);
    const total = rows.reduce((s, r) => s + Number(r.count), 0);
    const available = Number(rows.find(r => r.status === "available")?.count ?? 0);
    const onTrip = Number(rows.find(r => r.status === "on_trip")?.count ?? 0);
    return { total, available, onTrip };
  }),
});
