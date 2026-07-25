import { and, desc, eq, isNull, sql } from "drizzle-orm";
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
import { enterpriseProcedure, router } from "../_core/trpc";
import { requireDb, resolveTenantId } from "./_helpers";

const dashboardProcedure = enterpriseProcedure("dashboard", "dashboard");
const fleetProcedure = enterpriseProcedure("logistics", "fleet");

export const dashboardRouter = router({
  /** Main dashboard KPIs — every value is aggregated from the tenant-scoped database. */
  kpis: dashboardProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    const [
      vehicleRows,
      driverRows,
      shipmentRows,
      tripRows,
      customerRows,
      invoiceRows,
      locationRows,
      invoicedTotalRows,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(vehicles).where(eq(vehicles.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(drivers).where(eq(drivers.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(shipments).where(eq(shipments.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(trips).where(eq(trips.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(customers).where(eq(customers.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(invoices).where(eq(invoices.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(locations).where(eq(locations.tenantId, tenantId)),
      db
        .select({ total: sql<number>`COALESCE(SUM(${invoices.total}), 0)` })
        .from(invoices)
        .where(eq(invoices.tenantId, tenantId)),
    ]);

    return {
      vehicles: Number(vehicleRows[0]?.count ?? 0),
      drivers: Number(driverRows[0]?.count ?? 0),
      shipments: Number(shipmentRows[0]?.count ?? 0),
      trips: Number(tripRows[0]?.count ?? 0),
      customers: Number(customerRows[0]?.count ?? 0),
      invoices: Number(invoiceRows[0]?.count ?? 0),
      locations: Number(locationRows[0]?.count ?? 0),
      invoicedTotal: Number(invoicedTotalRows[0]?.total ?? 0),
    };
  }),

  recentShipments: fleetProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select()
      .from(shipments)
      .where(eq(shipments.tenantId, tenantId))
      .orderBy(desc(shipments.createdAt))
      .limit(10);
  }),

  activeIncidents: fleetProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select()
      .from(incidents)
      .where(and(eq(incidents.tenantId, tenantId), isNull(incidents.resolvedAt)))
      .orderBy(desc(incidents.createdAt))
      .limit(5);
  }),
});
