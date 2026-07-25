import { eq, sql } from "drizzle-orm";
import {
  customers,
  drivers,
  incidents,
  invoices,
  locations,
  shipments,
  trips,
  vehicles,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { resolveTenantId } from "./_helpers";

export const dashboardRouter = router({
  /** Main dashboard KPIs — every value is aggregated from the tenant-scoped database. */
  kpis: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      return {
        vehicles: 0,
        drivers: 0,
        shipments: 0,
        trips: 0,
        customers: 0,
        invoices: 0,
        locations: 0,
        revenue: 0,
      };
    }

    const tenantId = resolveTenantId(ctx.user);
    const [vehicleCount] = await db.select({ count: sql<number>`count(*)` }).from(vehicles).where(eq(vehicles.tenantId, tenantId));
    const [driverCount] = await db.select({ count: sql<number>`count(*)` }).from(drivers).where(eq(drivers.tenantId, tenantId));
    const [shipmentCount] = await db.select({ count: sql<number>`count(*)` }).from(shipments).where(eq(shipments.tenantId, tenantId));
    const [tripCount] = await db.select({ count: sql<number>`count(*)` }).from(trips).where(eq(trips.tenantId, tenantId));
    const [customerCount] = await db.select({ count: sql<number>`count(*)` }).from(customers).where(eq(customers.tenantId, tenantId));
    const [invoiceCount] = await db.select({ count: sql<number>`count(*)` }).from(invoices).where(eq(invoices.tenantId, tenantId));
    const [locationCount] = await db.select({ count: sql<number>`count(*)` }).from(locations).where(eq(locations.tenantId, tenantId));
    const [revenue] = await db
      .select({ total: sql<number>`COALESCE(SUM(total), 0)` })
      .from(invoices)
      .where(eq(invoices.tenantId, tenantId));

    return {
      vehicles: Number(vehicleCount?.count ?? 0),
      drivers: Number(driverCount?.count ?? 0),
      shipments: Number(shipmentCount?.count ?? 0),
      trips: Number(tripCount?.count ?? 0),
      customers: Number(customerCount?.count ?? 0),
      invoices: Number(invoiceCount?.count ?? 0),
      locations: Number(locationCount?.count ?? 0),
      revenue: Number(revenue?.total ?? 0),
    };
  }),

  recentShipments: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select()
      .from(shipments)
      .where(eq(shipments.tenantId, tenantId))
      .orderBy(sql`createdAt DESC`)
      .limit(10);
  }),

  activeIncidents: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select()
      .from(incidents)
      .where(eq(incidents.tenantId, tenantId))
      .orderBy(sql`createdAt DESC`)
      .limit(5);
  }),
});
