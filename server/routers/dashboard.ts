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
const reportsProcedure = enterpriseProcedure("reports", "reports");
const fleetProcedure = enterpriseProcedure("logistics", "fleet");

type Database = Awaited<ReturnType<typeof requireDb>>;

function hasDomainPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes("*") || permissions.includes(permission);
}

async function buildPermittedSummary(
  db: Database,
  tenantId: number,
  enabledModules: readonly string[],
  permissions: readonly string[],
) {
  const canViewFleet = enabledModules.includes("logistics")
    && hasDomainPermission(permissions, "fleet");
  const canViewCrm = hasDomainPermission(permissions, "crm");
  const canViewAccounting = hasDomainPermission(permissions, "accounting");
  const canViewLocations = hasDomainPermission(permissions, "locations");

  let vehicleCount: number | null = null;
  let driverCount: number | null = null;
  let shipmentCount: number | null = null;
  let tripCount: number | null = null;
  let customerCount: number | null = null;
  let invoiceCount: number | null = null;
  let locationCount: number | null = null;
  let invoicedTotal: number | null = null;

  if (canViewFleet) {
    const [vehicleRows, driverRows, shipmentRows, tripRows] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(vehicles).where(eq(vehicles.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(drivers).where(eq(drivers.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(shipments).where(eq(shipments.tenantId, tenantId)),
      db.select({ count: sql<number>`count(*)` }).from(trips).where(eq(trips.tenantId, tenantId)),
    ]);
    vehicleCount = Number(vehicleRows[0]?.count ?? 0);
    driverCount = Number(driverRows[0]?.count ?? 0);
    shipmentCount = Number(shipmentRows[0]?.count ?? 0);
    tripCount = Number(tripRows[0]?.count ?? 0);
  }

  if (canViewCrm) {
    const customerRows = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    customerCount = Number(customerRows[0]?.count ?? 0);
  }

  if (canViewAccounting) {
    const [invoiceRows, invoicedTotalRows] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(invoices).where(eq(invoices.tenantId, tenantId)),
      db
        .select({ total: sql<number>`COALESCE(SUM(${invoices.total}), 0)` })
        .from(invoices)
        .where(eq(invoices.tenantId, tenantId)),
    ]);
    invoiceCount = Number(invoiceRows[0]?.count ?? 0);
    invoicedTotal = Number(invoicedTotalRows[0]?.total ?? 0);
  }

  if (canViewLocations) {
    const locationRows = await db
      .select({ count: sql<number>`count(*)` })
      .from(locations)
      .where(eq(locations.tenantId, tenantId));
    locationCount = Number(locationRows[0]?.count ?? 0);
  }

  return {
    vehicles: vehicleCount,
    drivers: driverCount,
    shipments: shipmentCount,
    trips: tripCount,
    customers: customerCount,
    invoices: invoiceCount,
    locations: locationCount,
    invoicedTotal,
  };
}

export const dashboardRouter = router({
  /** Dashboard access opens the page; each KPI remains scoped to its domain permission. */
  kpis: dashboardProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return buildPermittedSummary(
      db,
      tenantId,
      ctx.enterpriseAccess.enabledModules,
      ctx.enterpriseAccess.permissions,
    );
  }),

  /** Reports use their own permission instead of inheriting dashboard access. */
  reportSummary: reportsProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return buildPermittedSummary(
      db,
      tenantId,
      ctx.enterpriseAccess.enabledModules,
      ctx.enterpriseAccess.permissions,
    );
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
