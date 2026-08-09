import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { eq, and, sql, desc } from "drizzle-orm";
import { shipments } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { nanoid } from "nanoid";
import { shipmentListInputSchema } from "./shipment-input";

export const shipmentsRouter = router({
  list: protectedProcedure.input(shipmentListInputSchema).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return [];
    const tenantId = resolveTenantId(ctx.user);
    const where = input?.status
      ? and(eq(shipments.tenantId, tenantId), eq(shipments.status, input.status))
      : eq(shipments.tenantId, tenantId);
    return db
      .select()
      .from(shipments)
      .where(where)
      .orderBy(desc(shipments.createdAt))
      .limit(input?.limit ?? 50);
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return null;
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select().from(shipments).where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId))).limit(1);
    return rows[0] ?? null;
  }),

  create: protectedProcedure.input(z.object({
    customerId: z.number(),
    originCity: z.string(),
    originAddress: z.string().optional(),
    originLat: z.number().optional(),
    originLng: z.number().optional(),
    destinationCity: z.string(),
    destinationAddress: z.string().optional(),
    destinationLat: z.number().optional(),
    destinationLng: z.number().optional(),
    cargoType: z.string().optional(),
    cargoDescription: z.string().optional(),
    weightKg: z.number().optional(),
    piecesCount: z.number().optional(),
    declaredValue: z.number().optional(),
    price: z.number().optional(),
    notes: z.string().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    const shipmentNumber = `SHP-${nanoid(8).toUpperCase()}`;
    const result = await db.insert(shipments).values({
      ...input,
      tenantId,
      shipmentNumber,
      insuranceActive: true,
      insurancePolicyRef: `INS-BURQ-${Date.now()}`,
    });
    return { id: result[0].insertId, shipmentNumber };
  }),

  updateStatus: protectedProcedure.input(z.object({
    id: z.number(),
    status: z.enum(["draft", "pending_approval", "approved", "assigned", "in_transit", "delivered", "pod_confirmed", "invoiced", "closed", "cancelled"]),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const tenantId = resolveTenantId(ctx.user);
    await db.update(shipments).set({ status: input.status }).where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId)));
    return { success: true };
  }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, inTransit: 0, delivered: 0, pending: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db.select({
      status: shipments.status,
      count: sql<number>`count(*)`,
    }).from(shipments).where(eq(shipments.tenantId, tenantId)).groupBy(shipments.status);
    const total = rows.reduce((s, r) => s + Number(r.count), 0);
    const inTransit = Number(rows.find(r => r.status === "in_transit")?.count ?? 0);
    const delivered = Number(rows.find(r => r.status === "delivered")?.count ?? 0);
    const pending = Number(rows.find(r => r.status === "pending_approval")?.count ?? 0);
    return { total, inTransit, delivered, pending };
  }),
});
