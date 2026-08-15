import { resolveTenantId } from "./_helpers";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { vehicles } from "../../drizzle/schema";
import { getDb } from "../db";
import { enterpriseAdminProcedure, enterpriseProcedure, router } from "../_core/trpc";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const fleetProcedure = enterpriseProcedure("logistics", "fleet");
const fleetAdminProcedure = enterpriseAdminProcedure("logistics", "fleet");

export const vehiclesRouter = router({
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
        tenantColumn: vehicles.tenantId,
        tenantId,
        searchColumns: [vehicles.plateNumber, vehicles.model],
        statusColumn: vehicles.status,
        input,
      });
      const [data, total] = await Promise.all([
        db.select().from(vehicles).where(where)
          .orderBy(vehicles.id)
          .limit(input.limit)
          .offset(pageOffset(input)),
        countRows(db, vehicles, where),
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
        .from(vehicles)
        .where(and(eq(vehicles.id, input.id), eq(vehicles.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: fleetProcedure
    .input(z.object({
      plateNumber: z.string().trim().min(1).max(20),
      vehicleType: z.string().trim().min(1).max(50),
      plateType: z.string().trim().max(20).optional(),
      make: z.string().trim().max(50).optional(),
      model: z.string().trim().max(50).optional(),
      year: z.number().int().min(1950).max(2100).optional(),
      color: z.string().trim().max(30).optional(),
      vin: z.string().trim().max(50).optional(),
      // Constrained to what the deployed column accepts, rather than widened
      // with a cast. The table is the authority on its own domain.
      fuelType: z.enum(["diesel", "petrol", "electric"]).optional(),
      tankCapacityLiters: z.number().nonnegative().optional(),
      maxPayloadKg: z.number().nonnegative().optional(),
      isOwned: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      // insertId is a MySQL result property; PostgreSQL returns the row.
      const inserted = await db
        .insert(vehicles)
        .values({ ...input, tenantId })
        .returning({ id: vehicles.id });
      const id = inserted[0]?.id;
      if (!id) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء المركبة",
        });
      }
      return { id };
    }),

  update: fleetProcedure
    .input(z.object({
      id: z.number().int().positive(),
      plateNumber: z.string().trim().min(1).max(20).optional(),
      vehicleType: z.string().trim().min(1).max(50).optional(),
      status: z.enum(["active", "maintenance", "inactive", "decommissioned"]).optional(),
      make: z.string().trim().max(50).optional(),
      model: z.string().trim().max(50).optional(),
      year: z.number().int().min(1950).max(2100).optional(),
      color: z.string().trim().max(30).optional(),
      currentLat: z.number().min(-90).max(90).optional(),
      currentLng: z.number().min(-180).max(180).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const { id, currentLat, currentLng, ...rest } = input;
      // numeric columns are string-typed in Drizzle so coordinates and money never pass
      // through a float. A latitude stored as float64 does not round-trip exactly, and
      // GPS evidence attached to an insurance claim must be byte-stable.
      const data = {
        ...rest,
        ...(currentLat === undefined ? {} : { currentLat: String(currentLat) }),
        ...(currentLng === undefined ? {} : { currentLng: String(currentLng) }),
      };
      await db
        .update(vehicles)
        .set(data)
        .where(and(eq(vehicles.id, id), eq(vehicles.tenantId, tenantId)));
      return { success: true };
    }),

  delete: fleetAdminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      await db
        .update(vehicles)
        .set({ status: "decommissioned" })
        .where(and(eq(vehicles.id, input.id), eq(vehicles.tenantId, tenantId)));
      return { success: true };
    }),

  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, active: 0, maintenance: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db
      .select({ status: vehicles.status, count: sql<number>`count(*)` })
      .from(vehicles)
      .where(eq(vehicles.tenantId, tenantId))
      .groupBy(vehicles.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const active = Number(rows.find(row => row.status === "active")?.count ?? 0);
    const maintenance = Number(rows.find(row => row.status === "maintenance")?.count ?? 0);
    return { total, active, maintenance };
  }),
});
