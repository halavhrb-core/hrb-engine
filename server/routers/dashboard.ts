import { resolveTenantId } from "./_helpers";
import { sql, eq } from "drizzle-orm";
import { vehicles, drivers, shipments, trips, customers, incidents, invoices } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const dashboardRouter = router({
  /** Main dashboard KPIs — all from real DB */
  kpis: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { vehicles: 0, drivers: 0, shipments: 0, trips: 0, customers: 0, revenue: 0 };
    const tenantId = resolveTenantId(ctx.user);

    const [vCount] = await db.select({ c: sql<number>`count(*)` }).from(vehicles).where(eq(vehicles.tenantId, tenantId));
    const [dCount] = await db.select({ c: sql<number>`count(*)` }).from(drivers).where(eq(drivers.tenantId, tenantId));
    const [sCount] = await db.select({ c: sql<number>`count(*)` }).from(shipments).where(eq(shipments.tenantId, tenantId));
    const [tCount] = await db.select({ c: sql<number>`count(*)` }).from(trips).where(eq(trips.tenantId, tenantId));
    const [cCount] = await db.select({ c: sql<number>`count(*)` }).from(customers).where(eq(customers.tenantId, tenantId));
    const [rev] = await db.select({ total: sql<number>`COALESCE(SUM(total), 0)` }).from(invoices).where(eq(invoices.tenantId, tenantId));

    return {
      vehicles: Number(vCount?.c ?? 0),
      drivers: Number(dCount?.c ?? 0),
      shipments: Number(sCount?.c ?? 0),
      trips: Number(tCount?.c ?? 0),
      customers: Number(cCount?.c ?? 0),
      revenue: Number(rev?.total ?? 0),
    };
  }),

  /** Recent activity */
  recentShipments: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(shipments).where(eq(shipments.tenantId, tenantId)).orderBy(sql`createdAt DESC`).limit(10);
  }),

  /** Active incidents */
  activeIncidents: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    return db.select().from(incidents).where(eq(incidents.tenantId, tenantId)).orderBy(sql`createdAt DESC`).limit(5);
  }),
});

