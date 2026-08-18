import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { customers, shipments } from "../../drizzle/schema";
import { getDb } from "../db";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { nanoid } from "nanoid";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const fleetProcedure = admittedEnterpriseProcedure("logistics", "fleet");
const shipmentStatus = z.enum([
  "pending",
  "returned",
  "draft",
  "pending_approval",
  "approved",
  "assigned",
  "in_transit",
  "delivered",
  "pod_confirmed",
  "invoiced",
  "closed",
  "cancelled",
]);
type ShipmentStatus = z.infer<typeof shipmentStatus>;

const ALLOWED_TRANSITIONS: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  pending: ["pending_approval", "cancelled"],
  returned: [],
  draft: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "cancelled"],
  approved: ["assigned", "cancelled"],
  assigned: ["in_transit", "cancelled"],
  in_transit: ["delivered", "cancelled"],
  delivered: ["pod_confirmed"],
  pod_confirmed: ["invoiced"],
  invoiced: ["closed"],
  closed: [],
  cancelled: [],
};

export const shipmentsRouter = router({
  list: fleetProcedure
    .input(listInput.extend({ status: shipmentStatus.optional() }))
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const where = buildListFilters({
        tenantColumn: shipments.tenantId,
        tenantId,
        searchColumns: [shipments.trackingNumber, shipments.origin, shipments.destination],
        statusColumn: shipments.status,
        input,
      });
      const [data, total] = await Promise.all([
        db.select().from(shipments).where(where)
          .orderBy(desc(shipments.createdAt))
          .limit(input.limit)
          .offset(pageOffset(input)),
        countRows(db, shipments, where),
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
        .from(shipments)
        .where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  create: fleetProcedure
    .input(z.object({
      customerId: z.number().int().positive(),
      originCity: z.string().trim().min(1).max(100),
      originAddress: z.string().trim().max(2_000).optional(),
      originLat: z.number().min(-90).max(90).optional(),
      originLng: z.number().min(-180).max(180).optional(),
      destinationCity: z.string().trim().min(1).max(100),
      destinationAddress: z.string().trim().max(2_000).optional(),
      destinationLat: z.number().min(-90).max(90).optional(),
      destinationLng: z.number().min(-180).max(180).optional(),
      cargoType: z.string().trim().max(64).optional(),
      cargoDescription: z.string().trim().max(5_000).optional(),
      weightKg: z.number().nonnegative().optional(),
      piecesCount: z.number().int().nonnegative().optional(),
      declaredValue: z.number().nonnegative().optional(),
      price: z.number().nonnegative().optional(),
      notes: z.string().trim().max(5_000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);

      const customerRows = await db
        .select({ id: customers.id, status: customers.status })
        .from(customers)
        .where(and(eq(customers.id, input.customerId), eq(customers.tenantId, tenantId)))
        .limit(1);
      const customer = customerRows[0];

      if (!customer || customer.status !== "active") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "العميل غير موجود أو غير نشط داخل المؤسسة الحالية",
        });
      }

      const shipmentNumber = `SHP-${nanoid(8).toUpperCase()}`;
      const inserted = await db
        .insert(shipments)
        .values({
          tenantId,
          trackingNumber: shipmentNumber,
          customerId: input.customerId,
          origin: input.originCity,
          destination: input.destinationCity,
          originCity: input.originCity,
          originAddress: input.originAddress ?? null,
          originLat: input.originLat === undefined ? null : String(input.originLat),
          originLng: input.originLng === undefined ? null : String(input.originLng),
          destinationCity: input.destinationCity,
          destinationAddress: input.destinationAddress ?? null,
          destinationLat: input.destinationLat === undefined ? null : String(input.destinationLat),
          destinationLng: input.destinationLng === undefined ? null : String(input.destinationLng),
          cargoType: input.cargoType ?? null,
          cargoDescription: input.cargoDescription ?? null,
          piecesCount: input.piecesCount ?? null,
          weight: input.weightKg === undefined ? null : String(input.weightKg),
          value: input.declaredValue === undefined ? null : String(input.declaredValue),
          insuredValue: input.declaredValue === undefined ? null : String(input.declaredValue),
          price: input.price === undefined ? null : String(input.price),
          notes: input.notes ?? null,
          status: "draft",
          insuranceActive: false,
          insurancePolicyRef: null,
        })
        .returning({ id: shipments.id });

      const shipmentId = inserted[0]?.id;
      if (!shipmentId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء الشحنة",
        });
      }

      return {
        id: shipmentId,
        shipmentNumber,
        insuranceActive: false,
      };
    }),

  updateStatus: fleetProcedure
    .input(z.object({
      id: z.number().int().positive(),
      status: shipmentStatus,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");
      const tenantId = resolveTenantId(ctx.user);
      const rows = await db
        .select({ status: shipments.status })
        .from(shipments)
        .where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId)))
        .limit(1);
      const currentStatus = rows[0]?.status;

      if (!currentStatus) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الشحنة غير موجودة" });
      }

      if (!ALLOWED_TRANSITIONS[currentStatus].includes(input.status)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `الانتقال من ${currentStatus} إلى ${input.status} غير مسموح`,
        });
      }

      await db
        .update(shipments)
        .set({ status: input.status })
        .where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId)));
      return { success: true, previousStatus: currentStatus, status: input.status };
    }),

  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { total: 0, inTransit: 0, delivered: 0, pending: 0 };
    const tenantId = resolveTenantId(ctx.user);
    const rows = await db
      .select({ status: shipments.status, count: sql<number>`count(*)` })
      .from(shipments)
      .where(eq(shipments.tenantId, tenantId))
      .groupBy(shipments.status);
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const inTransit = Number(rows.find(row => row.status === "in_transit")?.count ?? 0);
    const delivered = Number(rows.find(row => row.status === "delivered")?.count ?? 0);
    const pending = Number(rows.find(row => row.status === "pending_approval")?.count ?? 0);
    return { total, inTransit, delivered, pending };
  }),
});
