import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { drivers, vehicles } from "../../drizzle/schema";
import { getDb } from "../db";
import { enterpriseProcedure, router } from "../_core/trpc";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const fleetProcedure = enterpriseProcedure("logistics", "fleet");

async function assertVehicleInTenant(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  // The tenant contract is a string throughout: tenants.id and the tenant_id
  // column on 40-odd tables are varchar. This guard — which is what stops a
  // driver being assigned to another organisation's vehicle — could not compile
  // while its signature still expected a number.
  tenantId: string,
  vehicleId: number,
) {
  const rows = await db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.tenantId, tenantId)))
    .limit(1);

  if (!rows[0]) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "المركبة المحددة غير موجودة داخل المؤسسة الحالية",
    });
  }
}

export const driversRouter = router({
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
        tenantColumn: drivers.tenantId,
        tenantId,
        searchColumns: [drivers.name, drivers.phone, drivers.licenseNumber],
        statusColumn: drivers.status,
        input,
      });
      const [data, total] = await Promise.all([
        db.select().from(drivers).where(where)
          .orderBy(drivers.id)
          .limit(input.limit)
          .offset(pageOffset(input)),
        countRows(db, drivers, where),
      ]);
      return { data, total, page: input.page, limit: input.limit };
    }),

  get: fleetProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select()
        .from(drivers)
        .where(and(eq(drivers.id, input.id), eq(drivers.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: fleetProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      phone: z.string().trim().min(1).max(20),
      nationalId: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(255).optional(),
      licenseType: z.string().trim().max(50).optional(),
      licenseNumber: z.string().trim().max(50).optional(),
      assignedVehicleId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);

      if (input.assignedVehicleId) {
        await assertVehicleInTenant(db, tenantId, input.assignedVehicleId);
      }

      // insertId is a MySQL result property; PostgreSQL returns the row.
      const inserted = await db
        .insert(drivers)
        .values({ ...input, tenantId })
        .returning({ id: drivers.id });
      const id = inserted[0]?.id;
      if (!id) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء السائق",
        });
      }
      return { id };
    }),

  update: fleetProcedure
    .input(z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(255).optional(),
      phone: z.string().trim().min(1).max(20).optional(),
      status: z.enum(["available", "on_trip", "off_duty", "suspended"]).optional(),
      assignedVehicleId: z.number().int().positive().nullable().optional(),
      currentLat: z.number().min(-90).max(90).optional(),
      currentLng: z.number().min(-180).max(180).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const { id, ...data } = input;

      if (data.assignedVehicleId) {
        await assertVehicleInTenant(db, tenantId, data.assignedVehicleId);
      }

      await db
        .update(drivers)
        .set(data)
        .where(and(eq(drivers.id, id), eq(drivers.tenantId, tenantId)));
      return { success: true };
    }),

  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, available: 0, onTrip: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db
      .select({ status: drivers.status, count: sql<number>`count(*)` })
      .from(drivers)
      .where(eq(drivers.tenantId, tenantId))
      .groupBy(drivers.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const available = Number(rows.find(row => row.status === "available")?.count ?? 0);
    const onTrip = Number(rows.find(row => row.status === "on_trip")?.count ?? 0);
    return { total, available, onTrip };
  }),
});
