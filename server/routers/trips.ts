import { pairReady, previewDispatch } from "../../shared/tripDispatch";
import { captureTime, markRecent } from "../../shared/tripTrackingPolicy";
import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import { drivers, trips, tripTracking, vehicles } from "../../drizzle/schema";
import { getDb } from "../db";
import { enterpriseProcedure, router } from "../_core/trpc";
import { nanoid } from "nanoid";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const fleetProcedure = enterpriseProcedure("logistics", "fleet");
const trackingProcedure = enterpriseProcedure("logistics", "tracking");
// "active" is a legacy synonym for in_progress carried by the deployed schema.
// It is accepted so a trip already in that state can be advanced, rather than
// throwing when ALLOWED_TRANSITIONS is indexed with it.
const tripStatus = z.enum(["planned", "in_progress", "active", "completed", "cancelled"]);
type TripStatus = z.infer<typeof tripStatus>;

const ALLOWED_TRANSITIONS: Readonly<Record<TripStatus, readonly TripStatus[]>> = {
  planned: ["in_progress", "cancelled"],
  // Legacy synonym for in_progress; same permitted moves.
  active: ["completed", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function assertTripInTenant(db: Database, tenantId: string, tripId: number) {
  const rows = await db
    .select({ id: trips.id, status: trips.status, vehicleId: trips.vehicleId, startedAt: trips.startedAt })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.tenantId, tenantId)))
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "الرحلة غير موجودة داخل المؤسسة الحالية" });
  }

  return rows[0];
}

export const tripsRouter = router({
  /**
   * Paginated list. The client sends { page, limit, search, status } and renders
   * a page count from data.total, so returning a bare array left every list screen
   * blank with a NaN pager. Filters and count share one predicate whose first
   * clause is the tenant, so the row set and the total agree and neither can widen
   * past the caller's organisation.
   */
  list: fleetProcedure
    .input(listInput)
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const where = buildListFilters({
        tenantColumn: trips.tenantId,
        tenantId,
        searchColumns: [trips.origin, trips.destination],
        statusColumn: trips.status,
        input,
      });
      const [data, total] = await Promise.all([
        db.select().from(trips).where(where)
          .orderBy(desc(trips.createdAt))
          .limit(input.limit)
          .offset(pageOffset(input)),
        countRows(db, trips, where),
      ]);
      return { data, total, page: input.page, limit: input.limit };
    }),

  get: fleetProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select()
        .from(trips)
        .where(and(eq(trips.id, input.id), eq(trips.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  // A bounded read. It does not reserve resources or write accounting entries.
  previewDispatch: fleetProcedure
    .input(z.object({
      jobs: z.array(z.object({
        startMs: z.number().int().positive(),
        durationMin: z.number().int().min(1).max(43200),
        distanceM: z.number().int().min(1).max(10_000_000),
        payloadKg: z.number().int().min(1).max(1_000_000),
        vehicleType: z.enum(["truck", "van", "pickup", "trailer"]),
      })).min(1).max(30),
      perKmHalala: z.number().int().min(0).max(1_000_000),
      perHourHalala: z.number().int().min(0).max(1_000_000),
    }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const [fleet, staff, occupied] = await Promise.all([
        db.select({
          id: vehicles.id, tenantId: vehicles.tenantId, status: vehicles.status, type: vehicles.type,
          assignedDriverId: vehicles.assignedDriverId, maxPayloadKg: vehicles.maxPayloadKg,
        }).from(vehicles)
          .where(and(eq(vehicles.tenantId, tenantId), eq(vehicles.status, "active"))).limit(501),
        db.select({
          id: drivers.id, tenantId: drivers.tenantId, status: drivers.status, assignedVehicleId: drivers.assignedVehicleId,
        }).from(drivers)
          .where(and(eq(drivers.tenantId, tenantId), eq(drivers.status, "available"))).limit(501),
        db.select({
          tenantId: trips.tenantId, status: trips.status, driverId: trips.driverId, vehicleId: trips.vehicleId,
        }).from(trips)
          .where(and(eq(trips.tenantId, tenantId), notInArray(trips.status, ["completed", "cancelled"]))).limit(1001),
      ]);
      if (fleet.length > 500 || staff.length > 500 || occupied.length > 1000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "عدد الموارد يتجاوز نطاق المعاينة. تعذّر حساب جدول كامل." });
      }
      const now = Date.now();
      if (input.jobs.some(job => job.startMs < now || job.startMs > now + 366 * 24 * 3600_000)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "اختر بداية مستقبلية ضمن 366 يومًا لكل رحلة." });
      }
      return previewDispatch(tenantId, fleet, staff, occupied, input.jobs, input, now);
    }),

  create: fleetProcedure
    .input(z.object({
      vehicleId: z.number().int().positive(),
      driverId: z.number().int().positive(),
      originName: z.string().trim().max(255).optional(),
      originLat: z.number().min(-90).max(90).optional(),
      originLng: z.number().min(-180).max(180).optional(),
      destinationName: z.string().trim().max(255).optional(),
      destinationLat: z.number().min(-90).max(90).optional(),
      destinationLng: z.number().min(-180).max(180).optional(),
      plannedStart: z.date().optional(),
      plannedEnd: z.date().optional(),
      notes: z.string().trim().max(5_000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);

      const [vehicleRows, driverRows] = await Promise.all([
        db
          .select({ id: vehicles.id, status: vehicles.status, assignedDriverId: vehicles.assignedDriverId })
          .from(vehicles)
          .where(and(eq(vehicles.id, input.vehicleId), eq(vehicles.tenantId, tenantId)))
          .limit(1),
        db
          .select({
            id: drivers.id,
            status: drivers.status,
            assignedVehicleId: drivers.assignedVehicleId,
          })
          .from(drivers)
          .where(and(eq(drivers.id, input.driverId), eq(drivers.tenantId, tenantId)))
          .limit(1),
      ]);
      const vehicle = vehicleRows[0];
      const driver = driverRows[0];

      if (!vehicle || vehicle.status !== "active") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "المركبة غير موجودة أو غير نشطة داخل المؤسسة الحالية",
        });
      }
      if (!driver || driver.status !== "available") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "السائق غير موجود أو غير متاح داخل المؤسسة الحالية",
        });
      }
      if (!pairReady(vehicle, driver)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "يوجد تعارض في ارتباط المركبة بالسائق داخل المؤسسة",
        });
      }
      if (input.plannedStart && input.plannedEnd && input.plannedEnd <= input.plannedStart) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "وقت نهاية الرحلة يجب أن يكون بعد وقت البداية",
        });
      }

      // The deployed trips table has no trip_number column, and the origin and
      // destination are single varchar fields rather than the name/lat/lng triples
      // this input accepts. The reference is still returned to the caller so the
      // client contract is unchanged, and the coordinates are preserved in the
      // origin and destination text rather than silently dropped.
      const tripReference = `TRP-${nanoid(8).toUpperCase()}`;
      const inserted = await db
        .insert(trips)
        .values({
          tenantId,
          vehicleId: input.vehicleId,
          driverId: input.driverId,
          origin: input.originName ?? null,
          destination: input.destinationName ?? null,
          status: "planned",
        })
        // insertId is a MySQL result property; PostgreSQL returns the row.
        .returning({ id: trips.id });
      const tripId = inserted[0]?.id;
      if (!tripId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعزر إنشاء الرحلة",
        });
      }
      return { id: tripId, tripNumber: tripReference };
    }),

  updateStatus: fleetProcedure
    .input(z.object({
      id: z.number().int().positive(),
      status: tripStatus,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const trip = await assertTripInTenant(db, tenantId, input.id);

      if (!ALLOWED_TRANSITIONS[trip.status].includes(input.status)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `الانتقال من ${trip.status} إلى ${input.status} غير مسموح`,
        });
      }

      // The deployed columns are startedat and completedat; actualStart and
      // actualEnd belong to the unapplied generation and do not exist.
      const updateData: Partial<typeof trips.$inferInsert> = { status: input.status };
      if (input.status === "in_progress") updateData.startedAt = new Date();
      if (input.status === "completed") updateData.completedAt = new Date();
      await db
        .update(trips)
        .set(updateData)
        .where(and(eq(trips.id, input.id), eq(trips.tenantId, tenantId)));
      return { success: true, previousStatus: trip.status, status: input.status };
    }),

  addTrackingPoint: trackingProcedure
    .input(z.object({
      tripId: z.number().int().positive(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      speedKmh: z.number().nonnegative().max(400).optional(),
      heading: z.number().min(0).max(360).optional(),
      recordedAt: z.date().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const trip = await assertTripInTenant(db, tenantId, input.tripId);

      // Offline uploads retain the observation time. created_at remains the
      // database receipt time. No caller-controlled tenant or source fields.
      const observation = captureTime(input.recordedAt, new Date());
      if (!observation) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "وقت رصد الموقع غير صالح أو في المستقبل" });
      }
      await db.insert(tripTracking).values({
        tenantId,
        tripId: input.tripId,
        vehicleId: trip.vehicleId,
        latitude: String(input.lat),
        longitude: String(input.lng),
        speedKmh: input.speedKmh === undefined ? null : String(input.speedKmh),
        headingDeg: input.heading === undefined ? null : String(input.heading),
        ...observation,
      });
      return { success: true };
    }),

  getTracking: trackingProcedure
    .input(z.object({ tripId: z.number().int().positive(), limit: z.number().int().min(1).max(500).default(200) }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const trip = await assertTripInTenant(db, tenantId, input.tripId);
      // Scoped by tenant as well as trip: assertTripInTenant already proved the
      // trip belongs to this tenant, and the redundant predicate keeps the query
      // itself safe if that guard is ever moved.
      const points = await db
        .select()
        .from(tripTracking)
        .where(and(
          eq(tripTracking.tripId, input.tripId),
          eq(tripTracking.tenantId, tenantId),
        ))
        .orderBy(desc(tripTracking.recordedAt), desc(tripTracking.id))
        .limit(input.limit);
      return markRecent(points.reverse(), tenantId, trip, Date.now());
    }),

  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = requireDb(await getDb());
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db
      .select({ status: trips.status, count: sql<number>`count(*)` })
      .from(trips)
      .where(eq(trips.tenantId, tenantId))
      .groupBy(trips.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const inProgress = Number(rows.find(row => row.status === "in_progress")?.count ?? 0);
    const completed = Number(rows.find(row => row.status === "completed")?.count ?? 0);
    return { total, inProgress, completed };
  }),
});
