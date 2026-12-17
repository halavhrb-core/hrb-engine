import { TRPCError } from "@trpc/server";
import { checkedCount } from "../../shared/tenant-overview";
import { periodReport } from "./periodReport";
import { z } from "zod";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  branches,
  customers,
  drivers,
  incidents,
  invoices,
  shipments,
  trips,
  vehicles,
} from "../../drizzle/schema";
import { admittedEnterpriseProcedure, enterpriseProcedure, router } from "../_core/trpc";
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
  // The tenant identifier is a string. tenants.id is varchar(64) in the deployed
  // database, holding values such as 'burq-ghaith', and the tenant_id column on
  // every scoped table matches it. This signature previously declared number,
  // which is why ten queries in this file could not compile even though their
  // isolation was written correctly.
  tenantId: string,
  enabledModules: readonly string[],
  permissions: readonly string[],
) {
  const canViewFleet = enabledModules.includes("logistics")
    && hasDomainPermission(permissions, "fleet");
  const canViewCrm = enabledModules.includes("crm") && hasDomainPermission(permissions, "crm");
  const canViewAccounting = enabledModules.includes("accounting") && hasDomainPermission(permissions, "accounting");
  const canViewLocations = enabledModules.includes("locations") && hasDomainPermission(permissions, "locations");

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
    vehicleCount = checkedCount(vehicleRows[0]?.count);
    driverCount = checkedCount(driverRows[0]?.count);
    shipmentCount = checkedCount(shipmentRows[0]?.count);
    tripCount = checkedCount(tripRows[0]?.count);
  }

  if (canViewCrm) {
    const customerRows = await db
      .select({ count: sql<number>`count(*)` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    customerCount = checkedCount(customerRows[0]?.count);
  }

  if (canViewAccounting) {
    const [invoiceRows, invoicedTotalRows] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(invoices).where(eq(invoices.tenantId, tenantId)),
      db
        // The deployed invoices table stores the invoice value in `amount`;
        // `total` belongs to the unapplied MySQL generation and does not exist.
        .select({ total: sql<number>`COALESCE(SUM(${invoices.amount}), 0)` })
        .from(invoices)
        .where(eq(invoices.tenantId, tenantId)),
    ]);
    invoiceCount = checkedCount(invoiceRows[0]?.count);
    invoicedTotal = Number(invoicedTotalRows[0]?.total ?? 0);
  }

  if (canViewLocations) {
    // Counted from the deployed `branches` table rather than a `locations` table
    // that exists in no generation. A branch is the operating location in this
    // model — the Al-Sulay site is a branch and its warehouse sits inside it —
    // and branches already carries tenant_id, name and address.
    // See release-evidence/MISSING_TABLES_DECISION.md.
    const locationRows = await db
      .select({ count: sql<number>`count(*)` })
      .from(branches)
      .where(eq(branches.tenantId, tenantId));
    locationCount = checkedCount(locationRows[0]?.count);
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

/**
 * Status breakdown for the four overview screens.
 *
 * CommandCenter, LiveOperations and UnifiedWorkspace all call
 * dashboard.stats, which did not exist — the router exposed kpis, reportSummary,
 * recentShipments and activeIncidents. Every one of those pages casts its group
 * `as any`, so the eleven field errors underneath were suppressed and only the
 * missing-procedure error surfaced. None of the four has ever shown a figure.
 *
 * This is not a second source of truth alongside kpis: both read the same tables
 * under the same tenant predicate and the same permission gates. kpis returns flat
 * counts; stats adds the status dimension the overview screens display and groups
 * by entity.
 *
 * A group is null, never zero-filled, when the caller lacks the domain permission.
 * Zero asserts an empty fleet; null says the caller may not know. The pages read
 * with optional chaining and render nothing on null, which is the honest outcome.
 */
async function buildStatusBreakdown(
  db: Database,
  tenantId: string,
  enabledModules: readonly string[],
  permissions: readonly string[],
) {
  const canViewFleet = enabledModules.includes("logistics")
    && hasDomainPermission(permissions, "fleet");
  const canViewCrm = enabledModules.includes("crm") && hasDomainPermission(permissions, "crm");
  const canViewAccounting = enabledModules.includes("accounting") && hasDomainPermission(permissions, "accounting");

  let shipmentStats: { total: number; inTransit: number; delivered: number } | null = null;
  let vehicleStats: { total: number; active: number; maintenance: number } | null = null;
  let customerStats: { total: number } | null = null;
  let invoiceStats: { overdueCount: number; paidRevenue: number } | null = null;

  if (canViewFleet) {
    // One grouped pass per table rather than a query per status: the counts must
    // describe the same instant, and three sequential queries can straddle a write.
    const [shipmentRows, vehicleRows] = await Promise.all([
      db
        .select({ status: shipments.status, count: sql<number>`count(*)::int` })
        .from(shipments)
        .where(eq(shipments.tenantId, tenantId))
        .groupBy(shipments.status),
      db
        .select({ status: vehicles.status, count: sql<number>`count(*)::int` })
        .from(vehicles)
        .where(eq(vehicles.tenantId, tenantId))
        .groupBy(vehicles.status),
    ]);
    const shipmentBy = (status: string) =>
      Number(shipmentRows.find((row) => row.status === status)?.count ?? 0);
    const vehicleBy = (status: string) =>
      Number(vehicleRows.find((row) => row.status === status)?.count ?? 0);
    shipmentStats = {
      total: shipmentRows.reduce((sum, row) => sum + Number(row.count), 0),
      inTransit: shipmentBy("in_transit"),
      delivered: shipmentBy("delivered"),
    };
    vehicleStats = {
      total: vehicleRows.reduce((sum, row) => sum + Number(row.count), 0),
      active: vehicleBy("active"),
      maintenance: vehicleBy("maintenance"),
    };
  }

  if (canViewCrm) {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    customerStats = { total: Number(rows[0]?.count ?? 0) };
  }

  if (canViewAccounting) {
    // Both figures come from one pass so the overdue count and the collected
    // revenue cannot disagree about which invoices exist.
    //
    // Overdue is evaluated in the database against now(), not in Node: a comparison
    // split across two clocks can classify an invoice as overdue on one machine and
    // current on another. `amount` is the deployed column; `total` belongs to the
    // unapplied MySQL generation.
    const rows = await db
      .select({
        overdueCount: sql<number>`
          COUNT(*) FILTER (
            WHERE ${invoices.status} <> 'paid'
              AND ${invoices.status} <> 'cancelled'
              AND ${invoices.dueDate} IS NOT NULL
              AND ${invoices.dueDate} < now()
          )::int
        `,
        paidRevenue: sql<number>`
          COALESCE(SUM(${invoices.amount}) FILTER (WHERE ${invoices.status} = 'paid'), 0)
        `,
      })
      .from(invoices)
      .where(eq(invoices.tenantId, tenantId));
    invoiceStats = {
      overdueCount: Number(rows[0]?.overdueCount ?? 0),
      paidRevenue: Number(rows[0]?.paidRevenue ?? 0),
    };
  }

  return { shipmentStats, vehicleStats, customerStats, invoiceStats };
}

export const dashboardRouter = router({
  periodReport,
  tenantOverview: admittedEnterpriseProcedure("dashboard", "dashboard")
    .input(z.object({ scope: z.string().min(1).max(64) }).strict())
    .query(async ({ ctx, input }) => {
      const { tenantId, enterpriseAccess } = ctx;
      if (tenantId !== input.scope || enterpriseAccess.tenantId !== tenantId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "المؤسسة لا تطابق الجلسة الحالية." });
      }
      const summary = await buildPermittedSummary(
        await requireDb(), tenantId, enterpriseAccess.enabledModules, enterpriseAccess.permissions,
      );
      const { vehicles, drivers, shipments, trips, customers, invoices, locations } = summary;
      return {
        tenantId, generatedAt: new Date().toISOString(),
        counts: { vehicles, drivers, shipments, trips, customers, invoices, locations },
      };
    }),
  /**
   * Status breakdown for the overview screens. Same gate as kpis: the dashboard
   * permission opens the procedure, each group stays behind its domain permission.
   */
  stats: dashboardProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return buildStatusBreakdown(
      db,
      tenantId,
      ctx.enterpriseAccess.enabledModules,
      ctx.enterpriseAccess.permissions,
    );
  }),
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

  activeIncidents: fleetProcedure.input(z.object({limit:z.number().int().min(1).max(100).default(5),offset:z.number().int().min(0).max(1000000).default(0)}).optional()).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    return db
      .select()
      .from(incidents)
      .where(and(eq(incidents.tenantId, tenantId), isNull(incidents.resolvedAt)))
      .orderBy(desc(incidents.createdAt), desc(incidents.id))
      .limit(input?.limit ?? 5).offset(input?.offset ?? 0);
  }),
});
