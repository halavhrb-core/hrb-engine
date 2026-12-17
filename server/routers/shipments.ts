import { assertLegalDataAdmission } from "../_core/legalDataAdmission";
import * as proofStore from "../storage";
import { MAX_PROOF_BYTES, PROOF_PROTOCOL, evidenceRef, parseDeliveryImage, persistDeliveryImage, readDeliveryImage } from "./deliveryProof";
import { resolveTenantId } from "./_helpers";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { customers, deliveryEvidence, shipments } from "../../drizzle/schema";
import { getDb } from "../db";
import { admittedEnterpriseProcedure, enterpriseProcedure, router } from "../_core/trpc";
import { nanoid } from "nanoid";
import { listInput, buildListFilters, pageOffset, countRows, requireDb } from "./_pagination";

const fleetProcedure = enterpriseProcedure("logistics", "fleet");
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
  // 'pending' is the deployed column default and 'returned' predates the approval
  // workflow. Both exist on rows in the database but were absent from this map, so
  // ALLOWED_TRANSITIONS[currentStatus] returned undefined and .includes() threw at
  // runtime — meaning the status of any shipment left at the column default could
  // never be advanced. 'pending' is treated as equivalent to 'draft'; 'returned'
  // is terminal.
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
  /**
   * Paginated list. ShipmentsPage sends { page, limit, search, status } and renders
   * a page count from data.total, so a bare array left the screen blank with a NaN
   * pager.
   *
   * status keeps the shipmentStatus enum rather than the generic string the shared
   * input allows: the ten-state custody cycle is the legal spine of this table, and
   * an unrecognised value must be rejected at the boundary, not filtered against.
   */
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
      const db = requireDb(await getDb());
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
      const db = requireDb(await getDb());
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

      // This previously spread `input` wholesale into the insert. The input accepts
      // twelve fields that have no column on the deployed table — originAddress,
      // originLat, originLng, destinationAddress, destinationLat, destinationLng,
      // cargoType, cargoDescription, weightKg, piecesCount, declaredValue, price —
      // so the write either failed or silently discarded half the consignment
      // details. Each field is now mapped to the column that actually holds it.
      //
      // The identifier is written to trackingnumber, the deployed column, rather
      // than a shipment_number column that does not exist. declaredValue is stored
      // as insured_value: it is the declared cargo value cover is calculated on,
      // and pinning it at creation means a later edit cannot retroactively change
      // what was insured.
      const shipmentNumber = `SHP-${nanoid(8).toUpperCase()}`;
      const inserted = await db
        .insert(shipments)
        .values({
          tenantId,
          trackingNumber: shipmentNumber,
          customerId: input.customerId,
          // Keep the legacy city labels while persisting the structured fields
          // the API promises to accept. No shipment detail is silently discarded.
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
          // Cover is not active on creation. It is activated once the digital
          // waybill is issued and the GPS position is verified, at which point
          // insurance_policy_ref is pinned — the check constraint in
          // drizzle/0014_shipment_insurance_link.sql refuses active cover that
          // cannot name the policy backing it.
          insuranceActive: false,
          insurancePolicyRef: null,
        })
        // insertId is a MySQL result property; PostgreSQL returns the row.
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

  deliveryProof: admittedEnterpriseProcedure("logistics", "fleet")
    .input(z.object({ id: z.number().int().positive() }).strict())
    .query(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const [record] = await db
        .select({
          metadata: deliveryEvidence.metadata, digest: deliveryEvidence.contentSha256,
          ref: deliveryEvidence.evidenceReference, capturedAt: deliveryEvidence.capturedAt,
        })
        .from(deliveryEvidence)
        .innerJoin(shipments, and(
          eq(shipments.tenantId, deliveryEvidence.tenantId),
          eq(shipments.id, deliveryEvidence.shipmentId),
        ))
        .where(and(
          eq(deliveryEvidence.tenantId, tenantId), eq(deliveryEvidence.shipmentId, input.id),
          eq(deliveryEvidence.evidenceType, "PHOTO"),
          sql`${deliveryEvidence.metadata}->>'protocol' = ${PROOF_PROTOCOL}`,
        )).orderBy(desc(deliveryEvidence.id)).limit(1);
      if (!record?.digest || record.ref !== evidenceRef(input.id, record.digest)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "لم يُعثر على مرفق موثّق لهذه الشحنة." });
      }
      try {
        const image = await readDeliveryImage(proofStore, tenantId, input.id, record.digest, record.metadata);
        return { contentType: image.contentType, base64: image.bytes.toString("base64"),
          sha256: record.digest, capturedAt: record.capturedAt };
      } catch {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "تعذّر التحقق من محتوى المرفق المحفوظ." });
      }
    }),

  updateStatus: fleetProcedure
    .input(z.object({
      id: z.number().int().positive(),
      status: shipmentStatus,
      photo: z.object({
        contentType: z.enum(["image/jpeg", "image/png"]),
        base64: z.string().min(1).max(Math.ceil(MAX_PROOF_BYTES / 3) * 4),
      }).strict().optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      const db = requireDb(await getDb());
      const tenantId = resolveTenantId(ctx.user);
      const confirming = input.status === "pod_confirmed";
      if (confirming) await assertLegalDataAdmission(tenantId);
      const image = input.photo && confirming
        ? parseDeliveryImage(input.photo.base64, input.photo.contentType) : null;
      if ((confirming && !image) || (!confirming && input.photo)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "يتطلب تأكيد التسليم صورة JPEG أو PNG صالحة." });
      }
      return db.transaction(async tx => {
        // Serialize competing confirmations for this shipment. The generic
        // ingestion path accepts opaque references and cannot authorize PoD.
        const [shipment] = await tx.select({ status: shipments.status }).from(shipments)
          .where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId)))
          .limit(1).for("update");
        if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "الشحنة غير موجودة" });
        const currentStatus = shipment.status;
        if (image && currentStatus === "pod_confirmed") {
          const [saved] = await tx.select({ metadata: deliveryEvidence.metadata, id: deliveryEvidence.id })
            .from(deliveryEvidence).where(and(
              eq(deliveryEvidence.tenantId, tenantId), eq(deliveryEvidence.shipmentId, input.id),
              eq(deliveryEvidence.evidenceType, "PHOTO"), eq(deliveryEvidence.contentSha256, image.digest),
              eq(deliveryEvidence.evidenceReference, evidenceRef(input.id, image.digest)),
            )).limit(1);
          if (!saved) throw new TRPCError({ code: "CONFLICT", message: "سبق تأكيد التسليم بمرفق آخر." });
          try {
            await readDeliveryImage(proofStore, tenantId, input.id, image.digest, saved.metadata);
          } catch {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "تعذّر التحقق من المرفق السابق." });
          }
          return { success: true, previousStatus: currentStatus, status: input.status, proofId: saved.id, replayed: true };
        }
        if (!ALLOWED_TRANSITIONS[currentStatus]?.includes(input.status)) {
          throw new TRPCError({ code: "CONFLICT", message: "انتقال حالة الشحنة غير مسموح." });
        }
        let proofId: number | null = null;
        if (image) {
          const receivedAt = Date.now();
          let metadata;
          try {
            metadata = await persistDeliveryImage(proofStore, tenantId, input.id, image);
          } catch {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لم يُحفظ المرفق أو لم تتطابق بصمته. لم تُؤكد الشحنة." });
          }
          const [record] = await tx.insert(deliveryEvidence).values({
            tenantId, shipmentId: input.id, evidenceType: "PHOTO",
            evidenceReference: evidenceRef(input.id, image.digest), contentSha256: image.digest,
            capturedAt: receivedAt, capturedBy: ctx.user.id, metadata,
          }).returning({ id: deliveryEvidence.id });
          if (!record?.id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذّر تسجيل إثبات التسليم." });
          proofId = record.id;
        }
        const [updated] = await tx.update(shipments)
          .set({ status: input.status, ...(input.status === "delivered" ? { deliveredAt: new Date() } : {}) })
          .where(and(eq(shipments.id, input.id), eq(shipments.tenantId, tenantId), eq(shipments.status, currentStatus)))
          .returning({ id: shipments.id });
        if (!updated) throw new TRPCError({ code: "CONFLICT", message: "تغيّرت الشحنة. أعد تحميل بياناتها." });
        return { success: true, previousStatus: currentStatus, status: input.status, proofId, replayed: false };
      });
    }),

  stats: fleetProcedure.query(async ({ ctx }) => {
    const db = requireDb(await getDb());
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
