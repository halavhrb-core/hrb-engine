import { resolveTenantId } from "./_helpers";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { eq, and, sql, desc } from "drizzle-orm";
import { trips, tripTracking } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { nanoid } from "nanoid";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function assertTripBelongsToTenant(db: Database, tripId: number, tenantId: number) {
  const rows = await db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.tenantId, tenantId)))
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "الرحلة غير موجودة ضمن المؤسسة الحالية" });
  }
}

export const tripsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(trips).where(eq(trips.tenantId, tenantId)).orderBy(desc(trips.createdAt));
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(trips).where(and(eq(trips.id, input.id), eq(trips.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    vehicleId: z.number(),
    driverId: z.number(),
    originName: z.string().optional(),
    originLat: z.number().optional(),
    originLng: z.number().optional(),
    destinationName: z.string().optional(),
    destinationLat: z.number().optional(),
    destinationLng: z.number().optional(),
    plannedStart: z.date().optional(),
    plannedEnd: z.date().optional(),
    notes: z.string().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const tripNumber = `TRP-${nanoid(8).toUpperCase()}`;
    const result = await db.insert(trips).values({ ...input, tenantId, tripNumber });
    return { id: result[0].insertId, tripNumber };
  }),

  updateStatus: protectedProcedure.input(z.object({
    id: z.number(),
    status: z.enum(["planned", "in_progress", "completed", "cancelled"]),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const updateData: Record<string, unknown> = { status: input.status };
    if (input.status === "in_progress") updateData.actualStart = new Date();
    if (input.status === "completed") updateData.actualEnd = new Date();
    await db.update(trips).set(updateData).where(and(eq(trips.id, input.id), eq(trips.tenantId, tenantId)));
    return { success: true };
  }),

  addTrackingPoint: protectedProcedure.input(z.object({
    tripId: z.number(),
    lat: z.number(),
    lng: z.number(),
    speedKmh: z.number().optional(),
    heading: z.number().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    await assertTripBelongsToTenant(db, input.tripId, tenantId);
    await db.insert(tripTracking).values(input);
    return { success: true };
  }),

  getTracking: protectedProcedure.input(z.object({ tripId: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    await assertTripBelongsToTenant(db, input.tripId, tenantId);
    return db.select().from(tripTracking).where(eq(tripTracking.tripId, input.tripId));
  }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, inProgress: 0, completed: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({
      status: trips.status,
      count: sql<number>`count(*)`,
    }).from(trips).where(eq(trips.tenantId, tenantId)).groupBy(trips.status);
    const total = rows.reduce((s, r) => s + Number(r.count), 0);
    const inProgress = Number(rows.find(r => r.status === "in_progress")?.count ?? 0);
    const completed = Number(rows.find(r => r.status === "completed")?.count ?? 0);
    return { total, inProgress, completed };
  }),
});
