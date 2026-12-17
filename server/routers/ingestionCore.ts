import { createHash, randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  router,
  protectedProcedure,
  platformOwnerProcedure,
} from "../_core/trpc";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";
import { normalizeFarmIntake } from "../agricultureInput";
import {
  contractFor,
  contractForEntity,
  requireNonNegativeInteger,
  requireString,
  optionalFiniteNumber,
  optionalNumber,
  sectorContracts,
  type SectorCode,
  type SectorDataContract,
} from "../ingestion/contracts";

const SECTORS = [
  "SPARE_PARTS",
  "GROCERY",
  "LOGISTICS",
  "MANUFACTURING",
  "AGRICULTURE",
  "UNIVERSAL_ENTERPRISE",
] as const;
const MAX_STAGE_RECORDS = 1_000;
const MAX_PAYLOAD_BYTES = 256 * 1024;

type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type SqlExecutor = Pick<Database, "execute">;

function stableJson(value: JsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(value[key]!)}`)
    .join(",")}}`;
}

function sha256(value: JsonValue): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function requireOwner(ctx: {
  user: { id: number; role?: string } | null | undefined;
}) {
  if (!ctx.user || ctx.user.role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "OWNER_APPROVAL_REQUIRED",
    });
  }
  return ctx.user;
}

async function rows<T = Record<string, unknown>>(
  statement: ReturnType<typeof sql>,
  executor?: SqlExecutor,
): Promise<T[]> {
  const db = executor ?? (await getDb());
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "DATABASE_UNAVAILABLE",
    });
  const result = await db.execute(statement);
  return (result.rows ?? []) as unknown as T[];
}

async function audit(
  tenantId: string,
  batchId: string,
  actorId: number,
  action: string,
  detail: JsonValue,
  executor?: SqlExecutor,
) {
  await rows(
    sql`INSERT INTO intake_audit_log (tenant_id, batch_id, action, actor_id, correlation_id, detail)
    VALUES (${tenantId}, ${batchId}, ${action}, ${actorId}, ${randomUUID()}, ${JSON.stringify(detail)}::jsonb)`,
    executor,
  );
}

async function getBatch(tenantId: string, batchId: string) {
  const found = await rows<Record<string, unknown>>(
    sql`SELECT * FROM intake_batches WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
  );
  if (!found[0])
    throw new TRPCError({ code: "NOT_FOUND", message: "BATCH_NOT_FOUND" });
  return found[0];
}

type StagedCanonicalRecord = {
  id: number;
  external_id: string;
  checksum: string;
  normalized_payload: Record<string, unknown>;
  record_ordinal: number;
};

async function requireTenantReference(
  executor: SqlExecutor,
  tenantId: string,
  table: "trips" | "shipments",
  id: number,
  errorCode: string,
): Promise<void> {
  const result =
    table === "trips"
      ? await executor.execute(
          sql`SELECT 1 FROM trips WHERE tenant_id = ${tenantId} AND id = ${id} LIMIT 1`,
        )
      : await executor.execute(
          sql`SELECT 1 FROM shipments WHERE tenant_id = ${tenantId} AND id = ${id} LIMIT 1`,
        );
  if (result.rows.length === 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: errorCode });
  }
}

// Manual entry used to preserve case. Never silently choose one of two
// legacy aliases, or let a field be deactivated mid-apply.
async function activeFarmFieldId(executor: SqlExecutor, tenantId: string, code: string) {
  const matches = await rows<{ id: number; is_active: boolean }>(
    sql`SELECT id, is_active FROM farm_fields
        WHERE tenant_id = ${tenantId} AND upper(btrim(field_code)) = ${code}
        LIMIT 2 FOR SHARE`,
    executor,
  );
  if (matches.length !== 1 || !matches[0]?.is_active) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: matches.length > 1 ? "AMBIGUOUS_FARM_FIELD" : "FARM_FIELD_REFERENCE_NOT_FOUND",
    });
  }
  return matches[0].id;
}

async function insertCanonicalRecord(
  executor: SqlExecutor,
  tenantId: string,
  contract: SectorDataContract,
  record: StagedCanonicalRecord,
): Promise<{ targetId: number; targetEntityType: string; created: boolean }> {
  const payload = record.normalized_payload ?? {};
  if (contract.canonicalWrite.table === "staging_only") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "CANONICAL_WRITE_NOT_CONFIGURED",
    });
  }
  if (contract.canonicalWrite.table === "spare_parts") {
    const sku = requireString(payload.sku, "sku").toUpperCase();
    const name = requireString(payload.name, "name");
    const quantity = requireNonNegativeInteger(payload.quantity, "quantity");
    const costPrice = optionalNumber(payload.costPrice, "costPrice");
    const sellPrice = optionalNumber(payload.sellPrice, "sellPrice");
    const inserted =
      await executor.execute(sql`INSERT INTO spare_parts (tenant_id, sku, name, quantity, barcode, brand, category, cost_price, sell_price)
        VALUES (${tenantId}, ${sku}, ${name}, ${quantity}, ${typeof payload.barcode === "string" ? payload.barcode : null}, ${typeof payload.brand === "string" ? payload.brand : null}, ${typeof payload.category === "string" ? payload.category : null}, ${costPrice}, ${sellPrice})
        ON CONFLICT (tenant_id, sku) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM spare_parts WHERE tenant_id = ${tenantId} AND sku = ${sku}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "grocery_items") {
    const barcode = requireString(payload.barcode, "barcode").toUpperCase();
    const name = requireString(payload.name, "name");
    const quantity = requireNonNegativeInteger(payload.quantity, "quantity");
    const costPrice = optionalNumber(payload.costPrice, "costPrice");
    const sellPrice = optionalNumber(payload.sellPrice, "sellPrice");
    const inserted =
      await executor.execute(sql`INSERT INTO grocery_items (tenant_id, barcode, name, quantity, unit, category, batch_number, expiry_date, cost_price, sell_price)
        VALUES (${tenantId}, ${barcode}, ${name}, ${quantity}, ${typeof payload.unit === "string" ? payload.unit : "piece"}, ${typeof payload.category === "string" ? payload.category : null}, ${typeof payload.batchNumber === "string" ? payload.batchNumber : null}, ${typeof payload.expiryDate === "string" ? payload.expiryDate : null}, ${costPrice}, ${sellPrice})
        ON CONFLICT (tenant_id, barcode) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM grocery_items WHERE tenant_id = ${tenantId} AND barcode = ${barcode}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "trip_events") {
    const eventType = requireString(
      payload.eventType,
      "eventType",
    ).toUpperCase();
    const occurredAt = optionalNumber(payload.occurredAt, "occurredAt");
    if (occurredAt === null) throw new Error("REQUIRED_occurredAt");
    const tripId =
      payload.tripId === undefined || payload.tripId === null
        ? null
        : requireNonNegativeInteger(payload.tripId, "tripId");
    const shipmentId =
      payload.shipmentId === undefined || payload.shipmentId === null
        ? null
        : requireNonNegativeInteger(payload.shipmentId, "shipmentId");
    if (tripId !== null)
      await requireTenantReference(
        executor,
        tenantId,
        "trips",
        tripId,
        "TRIP_REFERENCE_NOT_FOUND",
      );
    if (shipmentId !== null)
      await requireTenantReference(
        executor,
        tenantId,
        "shipments",
        shipmentId,
        "SHIPMENT_REFERENCE_NOT_FOUND",
      );
    const inserted =
      await executor.execute(sql`INSERT INTO trip_events (tenant_id, trip_id, shipment_id, event_type, event_code, occurred_at)
        VALUES (${tenantId}, ${tripId}, ${shipmentId}, ${eventType}, ${typeof payload.eventCode === "string" ? payload.eventCode : null}, ${occurredAt}) RETURNING id`);
    return {
      targetId: Number((inserted.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: true,
    };
  }
  if (contract.canonicalWrite.table === "cold_chain_profiles") {
    const shipmentId = requireNonNegativeInteger(
      payload.shipmentId,
      "shipmentId",
    );
    await requireTenantReference(
      executor,
      tenantId,
      "shipments",
      shipmentId,
      "SHIPMENT_REFERENCE_NOT_FOUND",
    );
    const inserted =
      await executor.execute(sql`INSERT INTO cold_chain_profiles (tenant_id, shipment_id, min_temperature_c, max_temperature_c, monitoring_required, sensor_reference)
        VALUES (${tenantId}, ${shipmentId}, ${optionalFiniteNumber(payload.minTemperatureC, "minTemperatureC")}, ${optionalFiniteNumber(payload.maxTemperatureC, "maxTemperatureC")}, ${Boolean(payload.monitoringRequired)}, ${typeof payload.sensorReference === "string" ? payload.sensorReference : null})
        ON CONFLICT (tenant_id, shipment_id) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM cold_chain_profiles WHERE tenant_id = ${tenantId} AND shipment_id = ${shipmentId}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "delivery_evidence") {
    const shipmentId = requireNonNegativeInteger(
      payload.shipmentId,
      "shipmentId",
    );
    await requireTenantReference(
      executor,
      tenantId,
      "shipments",
      shipmentId,
      "SHIPMENT_REFERENCE_NOT_FOUND",
    );
    const evidenceType = requireString(
      payload.evidenceType,
      "evidenceType",
    ).toUpperCase();
    const evidenceReference = requireString(
      payload.evidenceReference,
      "evidenceReference",
    );
    const capturedAt = optionalNumber(payload.capturedAt, "capturedAt");
    if (capturedAt === null) throw new Error("REQUIRED_capturedAt");
    const inserted =
      await executor.execute(sql`INSERT INTO delivery_evidence (tenant_id, shipment_id, evidence_type, evidence_reference, captured_at)
        VALUES (${tenantId}, ${shipmentId}, ${evidenceType}, ${evidenceReference}, ${capturedAt}) ON CONFLICT (tenant_id, evidence_reference) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM delivery_evidence WHERE tenant_id = ${tenantId} AND evidence_reference = ${evidenceReference}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "payments") {
    const externalId = requireString(payload.externalId, "externalId");
    const amount = optionalNumber(payload.amount, "amount");
    if (amount === null) throw new Error("REQUIRED_amount");
    const paymentMethod = requireString(
      payload.paymentMethod,
      "paymentMethod",
    ).toUpperCase();
    const paymentStatus =
      typeof payload.paymentStatus === "string"
        ? payload.paymentStatus.toUpperCase()
        : "PENDING";
    const inserted =
      await executor.execute(sql`INSERT INTO payments (tenant_id, external_id, amount, payment_method, payment_status, paid_at, reference_number)
        VALUES (${tenantId}, ${externalId}, ${amount}, ${paymentMethod}, ${paymentStatus}, ${payload.paidAt === undefined ? null : optionalNumber(payload.paidAt, "paidAt")}, ${typeof payload.referenceNumber === "string" ? payload.referenceNumber : null}) ON CONFLICT (tenant_id, external_id) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM payments WHERE tenant_id = ${tenantId} AND external_id = ${externalId}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "manufacturing_products") {
    const sku = requireString(payload.sku, "sku").toUpperCase();
    const name = requireString(payload.name, "name");
    const inserted =
      await executor.execute(sql`INSERT INTO manufacturing_products (tenant_id, sku, name, category, unit)
        VALUES (${tenantId}, ${sku}, ${name}, ${typeof payload.category === "string" ? payload.category : null}, ${typeof payload.unit === "string" ? payload.unit : "piece"})
        ON CONFLICT (tenant_id, sku) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM manufacturing_products WHERE tenant_id = ${tenantId} AND sku = ${sku}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "production_batches") {
    const batchCode = requireString(
      payload.batchCode,
      "batchCode",
    ).toUpperCase();
    const productSku = requireString(
      payload.productSku,
      "productSku",
    ).toUpperCase();
    const product = await executor.execute(
      sql`SELECT id FROM manufacturing_products WHERE tenant_id = ${tenantId} AND sku = ${productSku} LIMIT 1`,
    );
    const productId = Number((product.rows as { id?: number }[])[0]?.id ?? 0);
    if (!productId)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "MANUFACTURING_PRODUCT_REFERENCE_NOT_FOUND",
      });
    const status =
      typeof payload.status === "string"
        ? payload.status.toUpperCase()
        : "PLANNED";
    if (!["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(status))
      throw new Error("INVALID_status");
    const inserted =
      await executor.execute(sql`INSERT INTO production_batches (tenant_id, batch_code, product_id, planned_quantity, produced_quantity, status)
        VALUES (${tenantId}, ${batchCode}, ${productId}, ${optionalNumber(payload.plannedQuantity, "plannedQuantity")}, ${optionalNumber(payload.producedQuantity, "producedQuantity")}, ${status})
        ON CONFLICT (tenant_id, batch_code) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await executor.execute(
      sql`SELECT id FROM production_batches WHERE tenant_id = ${tenantId} AND batch_code = ${batchCode}`,
    );
    return {
      targetId: Number((existing.rows as { id: number }[])[0]?.id),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  // Existing staged records may have been validated before these rules.
  if (contract.sectorCode === "AGRICULTURE") {
    const [issue] = normalizeFarmIntake(contract.entityType, payload);
    if (issue) throw new TRPCError({ code: "PRECONDITION_FAILED", message: issue.code });
  }
  if (contract.canonicalWrite.table === "farm_fields") {
    const fieldCode = requireString(payload.fieldCode, "fieldCode");
    const name = requireString(payload.name, "name");
    const irrigationType =
      typeof payload.irrigationType === "string"
        ? payload.irrigationType.toUpperCase()
        : null;
    if (
      irrigationType &&
      !["PIVOT", "DRIP", "FLOOD", "OTHER"].includes(irrigationType)
    )
      throw new Error("INVALID_irrigationType");
    const inserted =
      await executor.execute(sql`INSERT INTO farm_fields (tenant_id, field_code, name, region, area_hectares, irrigation_type)
        SELECT ${tenantId}, ${fieldCode}, ${name}, ${typeof payload.region === "string" ? payload.region : null}, ${optionalNumber(payload.areaHectares, "areaHectares")}, ${irrigationType}
        WHERE NOT EXISTS (
          SELECT 1 FROM farm_fields WHERE tenant_id = ${tenantId} AND upper(btrim(field_code)) = ${fieldCode}
        )
        ON CONFLICT (tenant_id, field_code) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    return {
      targetId: await activeFarmFieldId(executor, tenantId, fieldCode),
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  if (contract.canonicalWrite.table === "crop_cycles") {
    const cycleCode = requireString(payload.cycleCode, "cycleCode");
    const fieldCode = requireString(payload.fieldCode, "fieldCode");
    const fieldId = await activeFarmFieldId(executor, tenantId, fieldCode);
    const cultivationMode = requireString(
      payload.cultivationMode,
      "cultivationMode",
    ).toUpperCase();
    if (!["CONTINUOUS", "SEASONAL"].includes(cultivationMode))
      throw new Error("INVALID_cultivationMode");
    const inserted =
      await executor.execute(sql`INSERT INTO crop_cycles (tenant_id, cycle_code, field_id, crop_type, cultivation_mode, planted_at, expected_harvest_at)
        SELECT ${tenantId}, ${cycleCode}, ${fieldId}, ${requireString(payload.cropType, "cropType")}, ${cultivationMode}, ${payload.plantedAt ?? null}::date, ${payload.expectedHarvestAt ?? null}::date
        WHERE NOT EXISTS (
          SELECT 1 FROM crop_cycles WHERE tenant_id = ${tenantId} AND upper(btrim(cycle_code)) = ${cycleCode}
        )
        ON CONFLICT (tenant_id, cycle_code) DO NOTHING RETURNING id`);
    const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
    if (targetId)
      return {
        targetId,
        targetEntityType: contract.canonicalWrite.targetEntityType,
        created: true,
      };
    const existing = await rows<{ id: number; field_id: number }>(
      sql`SELECT id, field_id FROM crop_cycles
          WHERE tenant_id = ${tenantId} AND upper(btrim(cycle_code)) = ${cycleCode}
          LIMIT 2 FOR SHARE`,
      executor,
    );
    if (existing.length !== 1 || existing[0]?.field_id !== fieldId) {
      throw new TRPCError({ code: "CONFLICT", message: "CROP_CYCLE_REFERENCE_CONFLICT" });
    }
    return {
      targetId: existing[0].id,
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: false,
    };
  }
  const trackingNumber = requireString(
    payload.trackingNumber,
    "trackingNumber",
  ).toUpperCase();
  const originCity = requireString(payload.originCity, "originCity");
  const destinationCity = requireString(
    payload.destinationCity,
    "destinationCity",
  );
  const weight = optionalNumber(payload.weight, "weight");
  const value = optionalNumber(payload.value, "value");
  const piecesCount =
    payload.piecesCount === undefined || payload.piecesCount === null
      ? null
      : requireNonNegativeInteger(payload.piecesCount, "piecesCount");
  // The deployed legacy schema still has a global unique trackingnumber in
  // addition to the tenant-scoped partial index. A targeted ON CONFLICT clause
  // cannot name that partial index, so catch a conflict generically, then prove
  // the existing row belongs to this tenant before treating it as idempotent.
  const inserted =
    await executor.execute(sql`INSERT INTO shipments (tenant_id, trackingnumber, origin_city, destination_city, cargo_type, cargo_description, weight, value, pieces_count, status)
      VALUES (${tenantId}, ${trackingNumber}, ${originCity}, ${destinationCity}, ${typeof payload.cargoType === "string" ? payload.cargoType : null}, ${typeof payload.cargoDescription === "string" ? payload.cargoDescription : null}, ${weight}, ${value}, ${piecesCount}, 'draft')
      ON CONFLICT DO NOTHING RETURNING id`);
  const targetId = Number((inserted.rows as { id?: number }[])[0]?.id ?? 0);
  if (targetId)
    return {
      targetId,
      targetEntityType: contract.canonicalWrite.targetEntityType,
      created: true,
    };
  const existing = await executor.execute(
    sql`SELECT id FROM shipments WHERE tenant_id = ${tenantId} AND trackingnumber = ${trackingNumber}`,
  );
  const existingId = Number((existing.rows as { id?: number }[])[0]?.id ?? 0);
  if (!existingId)
    throw new TRPCError({
      code: "CONFLICT",
      message: "TRACKING_NUMBER_GLOBAL_COLLISION",
    });
  return {
    targetId: existingId,
    targetEntityType: contract.canonicalWrite.targetEntityType,
    created: false,
  };
}

async function deleteCanonicalRecord(
  executor: SqlExecutor,
  tenantId: string,
  targetEntityType: string,
  targetId: number,
): Promise<boolean> {
  const result =
    targetEntityType === "SPARE_PART"
      ? await executor.execute(
          sql`DELETE FROM spare_parts WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
        )
      : targetEntityType === "GROCERY_ITEM"
        ? await executor.execute(
            sql`DELETE FROM grocery_items WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
          )
        : targetEntityType === "TRIP_EVENT"
          ? await executor.execute(
              sql`DELETE FROM trip_events WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
            )
          : targetEntityType === "COLD_CHAIN_PROFILE"
            ? await executor.execute(
                sql`DELETE FROM cold_chain_profiles WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
              )
            : targetEntityType === "DELIVERY_EVIDENCE"
              ? await executor.execute(
                  sql`DELETE FROM delivery_evidence WHERE tenant_id = ${tenantId} AND id = ${targetId}
                    AND (metadata->>'protocol') IS DISTINCT FROM 'hrb.delivery.photo.v1' RETURNING id`,
                )
              : targetEntityType === "PAYMENT"
                ? await executor.execute(
                    sql`DELETE FROM payments WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                  )
                : targetEntityType === "MANUFACTURING_PRODUCT"
                  ? await executor.execute(
                      sql`DELETE FROM manufacturing_products WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                    )
                  : targetEntityType === "PRODUCTION_BATCH"
                    ? await executor.execute(
                        sql`DELETE FROM production_batches WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                      )
                    : targetEntityType === "FARM_FIELD"
                      ? await executor.execute(
                          sql`DELETE FROM farm_fields WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                        )
                      : targetEntityType === "CROP_CYCLE"
                        ? await executor.execute(
                            sql`DELETE FROM crop_cycles WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                          )
                        : targetEntityType === "SHIPMENT"
                          ? await executor.execute(
                              sql`DELETE FROM shipments WHERE tenant_id = ${tenantId} AND id = ${targetId} RETURNING id`,
                            )
                          : (() => {
                              throw new TRPCError({
                                code: "PRECONDITION_FAILED",
                                message: "UNKNOWN_CANONICAL_ENTITY",
                              });
                            })();
  return Boolean((result.rows as { id?: number }[])[0]?.id);
}

const stageRecordSchema = z.object({
  recordOrdinal: z.number().int().positive(),
  externalId: z.string().trim().min(1).max(255),
  entityType: z.string().trim().min(1).max(64),
  rawPayload: z.record(z.string(), z.unknown()),
  provenance: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Intake Core stage 1. It is intentionally unable to write canonical business
 * tables. A later, separately gated stage may map and apply a verified batch.
 */
export const ingestionCoreRouter = router({
  startBatch: protectedProcedure
    .input(
      z.object({
        sourceId: z.string().trim().min(1).max(128),
        sourceVersion: z.number().int().positive().optional(),
        sectorCode: z.enum(SECTORS),
        mappingVersion: z.number().int().positive().default(1),
        expectedRecordCount: z
          .number()
          .int()
          .nonnegative()
          .max(1_000_000)
          .optional(),
        sourceChecksum: z
          .string()
          .regex(/^[a-f0-9]{64}$/i)
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      const batchId = `INTK-${randomUUID()}`;
      await rows(sql`INSERT INTO intake_batches (batch_id, tenant_id, source_id, source_version, sector_code, status, mapping_version, source_checksum, expected_record_count, created_by, checkpoint)
        VALUES (${batchId}, ${tenantId}, ${input.sourceId}, ${input.sourceVersion ?? null}, ${input.sectorCode}, 'DISCOVERED', ${input.mappingVersion}, ${input.sourceChecksum ?? null}, ${input.expectedRecordCount ?? null}, ${user.id}, ${JSON.stringify({ lastOrdinal: 0, state: "DISCOVERED" })}::jsonb)`);
      await audit(tenantId, batchId, user.id, "BATCH_STARTED", {
        sectorCode: input.sectorCode,
        sourceId: input.sourceId,
        mappingVersion: input.mappingVersion,
      });
      return {
        batchId,
        status: "DISCOVERED" as const,
        sectorCode: input.sectorCode,
      };
    }),

  stageRecords: protectedProcedure
    .input(
      z.object({
        batchId: z.string().trim().min(1).max(96),
        records: z.array(stageRecordSchema).min(1).max(MAX_STAGE_RECORDS),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      const batch = await getBatch(tenantId, input.batchId);
      if (!["DISCOVERED", "STAGED"].includes(String(batch.status))) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "BATCH_NOT_ACCEPTING_STAGING",
        });
      }

      const ordinalSet = new Set<number>();
      const externalSet = new Set<string>();
      for (const record of input.records) {
        if (
          ordinalSet.has(record.recordOrdinal) ||
          externalSet.has(record.externalId)
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "DUPLICATE_RECORD_IN_REQUEST",
          });
        }
        const bytes = Buffer.byteLength(
          stableJson(record.rawPayload as JsonValue),
        );
        if (bytes > MAX_PAYLOAD_BYTES)
          throw new TRPCError({
            code: "PAYLOAD_TOO_LARGE",
            message: "STAGING_RECORD_TOO_LARGE",
          });
        ordinalSet.add(record.recordOrdinal);
        externalSet.add(record.externalId);
      }

      let staged = 0;
      let idempotent = 0;
      for (const record of input.records) {
        const checksum = sha256(record.rawPayload as JsonValue);
        const existing = await rows<{ checksum: string; status: string }>(
          sql`SELECT checksum, status FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND external_id = ${record.externalId}`,
        );
        if (existing[0]) {
          if (existing[0].checksum !== checksum) {
            throw new TRPCError({
              code: "CONFLICT",
              message: `STAGED_RECORD_CONTENT_CHANGED:${record.externalId}`,
            });
          }
          idempotent += 1;
          continue;
        }
        await rows(sql`INSERT INTO intake_staging_records (tenant_id, batch_id, record_ordinal, external_id, entity_type, checksum, raw_payload, provenance, status, validation_errors)
          VALUES (${tenantId}, ${input.batchId}, ${record.recordOrdinal}, ${record.externalId}, ${record.entityType}, ${checksum}, ${JSON.stringify(record.rawPayload)}::jsonb, ${JSON.stringify(record.provenance ?? {})}::jsonb, 'RAW', '[]'::jsonb)`);
        staged += 1;
      }

      const count = await rows<{ count: number }>(
        sql`SELECT COUNT(*)::int AS count FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      const lastOrdinal = await rows<{ last_ordinal: number }>(
        sql`SELECT COALESCE(MAX(record_ordinal), 0)::int AS last_ordinal FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      const checkpoint = {
        lastOrdinal: lastOrdinal[0]?.last_ordinal ?? 0,
        state: "STAGED",
      };
      await rows(
        sql`UPDATE intake_batches SET status = 'STAGED', staged_record_count = ${count[0]?.count ?? 0}, checkpoint = ${JSON.stringify(checkpoint)}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      await audit(tenantId, input.batchId, user.id, "RECORDS_STAGED", {
        received: input.records.length,
        staged,
        idempotent,
        checkpoint,
      });
      return {
        batchId: input.batchId,
        status: "STAGED" as const,
        staged,
        idempotent,
        checkpoint,
      };
    }),

  configureMapping: protectedProcedure
    .input(
      z.object({
        sectorCode: z.enum(SECTORS),
        mappingVersion: z.number().int().positive().default(1),
        rules: z
          .array(
            z.object({
              entityType: z.string().trim().min(1).max(64),
              sourceField: z.string().trim().min(1).max(128),
              targetField: z.string().trim().min(1).max(128),
              transformCode: z
                .enum(["IDENTITY", "TRIM", "UPPERCASE", "LOWERCASE", "NUMBER"])
                .optional(),
              defaultValue: z.unknown().optional(),
              isRequired: z.boolean().default(false),
            }),
          )
          .min(1)
          .max(1_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      for (const rule of input.rules) {
        await rows(sql`INSERT INTO intake_mapping_rules (tenant_id, sector_code, mapping_version, entity_type, source_field, target_field, transform_code, default_value, is_required, is_active, created_by)
          VALUES (${tenantId}, ${input.sectorCode}, ${input.mappingVersion}, ${rule.entityType}, ${rule.sourceField}, ${rule.targetField}, ${rule.transformCode ?? "IDENTITY"}, ${rule.defaultValue === undefined ? null : JSON.stringify(rule.defaultValue)}::jsonb, ${rule.isRequired}, true, ${user.id})
          ON CONFLICT (tenant_id, sector_code, mapping_version, entity_type, source_field, target_field)
          DO UPDATE SET transform_code = EXCLUDED.transform_code, default_value = EXCLUDED.default_value, is_required = EXCLUDED.is_required, is_active = true, updated_at = ${Date.now()}`);
      }
      return {
        sectorCode: input.sectorCode,
        mappingVersion: input.mappingVersion,
        configured: input.rules.length,
      };
    }),

  dryRun: protectedProcedure
    .input(z.object({ batchId: z.string().trim().min(1).max(96) }))
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      const batch = (await getBatch(tenantId, input.batchId)) as {
        status: string;
        sector_code: string;
        mapping_version: number;
      };
      if (!["STAGED", "DRY_RUN_COMPLETE"].includes(batch.status)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "BATCH_NOT_READY_FOR_DRY_RUN",
        });
      }
      await rows(
        sql`UPDATE intake_batches SET status = 'VALIDATING', updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      const records = await rows<{
        id: number;
        entity_type: string;
        raw_payload: Record<string, unknown>;
      }>(
        sql`SELECT id, entity_type, raw_payload FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND status IN ('RAW','VALID','NEEDS_MAPPING','QUARANTINED') ORDER BY record_ordinal`,
      );
      const rules = await rows<{
        entity_type: string;
        source_field: string;
        target_field: string;
        transform_code: string;
        default_value: unknown;
        is_required: boolean;
      }>(
        sql`SELECT entity_type, source_field, target_field, transform_code, default_value, is_required FROM intake_mapping_rules WHERE tenant_id = ${tenantId} AND sector_code = ${batch.sector_code} AND mapping_version = ${batch.mapping_version} AND is_active = true ORDER BY id`,
      );
      const byEntity = new Map<string, typeof rules>();
      for (const rule of rules)
        byEntity.set(rule.entity_type, [
          ...(byEntity.get(rule.entity_type) ?? []),
          rule,
        ]);
      let valid = 0;
      let needsMapping = 0;
      let quarantined = 0;
      for (const record of records) {
        const entityRules = byEntity.get(record.entity_type) ?? [];
        if (entityRules.length === 0) {
          await rows(
            sql`UPDATE intake_staging_records SET status = 'NEEDS_MAPPING', normalized_payload = NULL, validation_errors = ${JSON.stringify([{ code: "MAPPING_MISSING", entityType: record.entity_type }])}::jsonb, processed_at = ${Date.now()}, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND id = ${record.id}`,
          );
          needsMapping += 1;
          continue;
        }
        const normalized: Record<string, unknown> = {};
        const errors: { code: string; field: string }[] = [];
        for (const rule of entityRules) {
          const sourceValue = rule.source_field
            .split(".")
            .reduce<unknown>(
              (value, key) =>
                value && typeof value === "object"
                  ? (value as Record<string, unknown>)[key]
                  : undefined,
              record.raw_payload,
            );
          const rawValue =
            sourceValue === undefined ||
            sourceValue === null ||
            sourceValue === ""
              ? rule.default_value
              : sourceValue;
          if (
            rule.is_required &&
            (rawValue === undefined || rawValue === null || rawValue === "")
          ) {
            errors.push({
              code: "REQUIRED_FIELD_MISSING",
              field: rule.source_field,
            });
            continue;
          }
          // An optional source field without a default is absent, not a null
          // canonical value. Omitting it prevents nullable foreign references
          // such as tripId/shipmentId from being coerced to numeric zero later.
          if (
            !rule.is_required &&
            (rawValue === undefined || rawValue === null || rawValue === "")
          ) {
            continue;
          }
          let value = rawValue;
          if (typeof value === "string") {
            const stringValue = value;
            if (rule.transform_code === "TRIM") value = stringValue.trim();
            if (rule.transform_code === "UPPERCASE")
              value = stringValue.toUpperCase();
            if (rule.transform_code === "LOWERCASE")
              value = stringValue.toLowerCase();
            if (rule.transform_code === "NUMBER") value = Number(stringValue);
          }
          const targetPath = rule.target_field.split(".");
          let cursor = normalized;
          for (const key of targetPath.slice(0, -1))
            cursor =
              (cursor[key] as Record<string, unknown>) ??
              ((cursor[key] = {} as Record<string, unknown>) as Record<
                string,
                unknown
              >);
          cursor[targetPath.at(-1)!] = value;
        }
        if (batch.sector_code === "AGRICULTURE") {
          errors.push(...normalizeFarmIntake(record.entity_type, normalized));
        }
        const status = errors.length ? "QUARANTINED" : "VALID";
        await rows(
          sql`UPDATE intake_staging_records SET status = ${status}, normalized_payload = ${JSON.stringify(normalized)}::jsonb, validation_errors = ${JSON.stringify(errors)}::jsonb, processed_at = ${Date.now()}, quarantined_at = ${errors.length ? Date.now() : null}, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND id = ${record.id}`,
        );
        if (errors.length) quarantined += 1;
        else valid += 1;
      }
      const total = await rows<{
        staged: number;
        valid: number;
        mapping: number;
        quarantined: number;
      }>(
        sql`SELECT COUNT(*)::int AS staged, COUNT(*) FILTER (WHERE status = 'VALID')::int AS valid, COUNT(*) FILTER (WHERE status = 'NEEDS_MAPPING')::int AS mapping, COUNT(*) FILTER (WHERE status = 'QUARANTINED')::int AS quarantined FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      const report = {
        staged: total[0]?.staged ?? 0,
        valid: total[0]?.valid ?? 0,
        needsMapping: total[0]?.mapping ?? 0,
        quarantined: total[0]?.quarantined ?? 0,
        readyForHumanApproval:
          (total[0]?.valid ?? 0) > 0 && (total[0]?.mapping ?? 0) === 0,
      };
      const checkpoint = {
        lastOrdinal:
          (
            await rows<{ last_ordinal: number }>(
              sql`SELECT COALESCE(MAX(record_ordinal), 0)::int AS last_ordinal FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
            )
          )[0]?.last_ordinal ?? 0,
        state: "DRY_RUN_COMPLETE",
      };
      await rows(
        sql`UPDATE intake_batches SET status = 'DRY_RUN_COMPLETE', valid_record_count = ${report.valid}, quarantined_record_count = ${report.quarantined}, dry_run_report = ${JSON.stringify(report)}::jsonb, checkpoint = ${JSON.stringify(checkpoint)}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      await audit(tenantId, input.batchId, user.id, "DRY_RUN_COMPLETED", {
        ...report,
        processedNow: records.length,
        validNow: valid,
        needsMappingNow: needsMapping,
        quarantinedNow: quarantined,
      });
      return {
        batchId: input.batchId,
        status: "DRY_RUN_COMPLETE" as const,
        report,
        checkpoint,
      };
    }),

  applyBatch: protectedProcedure
    .input(
      z.object({
        batchId: z.string().trim().min(1).max(96),
        humanApprovalReference: z.string().trim().min(3).max(128),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      let lastOrdinal = 0;
      let writeStarted = false;
      const database = await getDb();
      if (!database)
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "DATABASE_UNAVAILABLE",
        });

      try {
        return await database.transaction(async (tx) => {
          const executor = tx as unknown as SqlExecutor;
          const [batch] = await rows<{
            status: string;
            sector_code: SectorCode;
            dry_run_report: { readyForHumanApproval?: boolean } | null;
          }>(
            sql`SELECT status, sector_code, dry_run_report FROM intake_batches
              WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}
              FOR UPDATE`,
            executor,
          );
          if (!batch)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "BATCH_NOT_FOUND",
            });
          if (batch.status === "ACCEPTED") {
            return {
              batchId: input.batchId,
              status: "ACCEPTED" as const,
              idempotent: true,
            };
          }
          if (
            batch.status !== "DRY_RUN_COMPLETE" ||
            !batch.dry_run_report?.readyForHumanApproval
          ) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "DRY_RUN_AND_HUMAN_APPROVAL_REQUIRED",
            });
          }

          const candidates = await rows<
            StagedCanonicalRecord & { entity_type: string }
          >(
            sql`
            SELECT id, external_id, checksum, normalized_payload, record_ordinal, entity_type
            FROM intake_staging_records
            WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND status = 'VALID'
            ORDER BY record_ordinal
            FOR UPDATE`,
            executor,
          );
          if (!candidates.length) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "NO_VALID_RECORDS_TO_APPLY",
            });
          }
          for (const candidate of candidates) {
            try {
              contractForEntity(batch.sector_code, candidate.entity_type);
            } catch {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "SECTOR_CONTRACT_ENTITY_MISMATCH",
              });
            }
          }

          await rows(
            sql`UPDATE intake_batches SET status = 'IMPORTING', checkpoint = ${JSON.stringify({ state: "IMPORTING", lastOrdinal: 0 })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
            executor,
          );
          writeStarted = true;
          let written = 0;
          let acceptedExisting = 0;
          for (const record of candidates) {
            const result = await insertCanonicalRecord(
              executor,
              tenantId,
              contractForEntity(batch.sector_code, record.entity_type),
              record,
            );
            if (result.created) {
              await rows(
                sql`INSERT INTO intake_canonical_writes (tenant_id, batch_id, staging_record_id, target_entity_type, target_entity_id, external_id, checksum)
                VALUES (${tenantId}, ${input.batchId}, ${record.id}, ${result.targetEntityType}, ${result.targetId}, ${record.external_id}, ${record.checksum})`,
                executor,
              );
              await rows(
                sql`UPDATE intake_staging_records SET status = 'WRITTEN', target_entity_type = ${result.targetEntityType}, target_entity_id = ${result.targetId}, processed_at = ${Date.now()}, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND id = ${record.id}`,
                executor,
              );
              written += 1;
            } else {
              // An existing tenant-local natural key is an idempotent observation,
              // never a batch-owned row; rollback must not delete it.
              await rows(
                sql`UPDATE intake_staging_records SET status = 'ACCEPTED', target_entity_type = ${result.targetEntityType}, target_entity_id = ${result.targetId}, processed_at = ${Date.now()}, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND id = ${record.id}`,
                executor,
              );
              acceptedExisting += 1;
            }
            lastOrdinal = record.record_ordinal;
            await rows(
              sql`UPDATE intake_batches SET checkpoint = ${JSON.stringify({ state: "IMPORTING", lastOrdinal })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
              executor,
            );
          }

          await rows(
            sql`UPDATE intake_batches SET status = 'ACCEPTED', written_record_count = ${written}, accepted_by = ${user.id}, accepted_at = ${Date.now()}, checkpoint = ${JSON.stringify({ state: "ACCEPTED", lastOrdinal })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
            executor,
          );
          await audit(
            tenantId,
            input.batchId,
            user.id,
            "CANONICAL_WRITE_ACCEPTED",
            {
              humanApprovalReference: input.humanApprovalReference,
              written,
              acceptedExisting,
              sectorCode: batch.sector_code,
            },
            executor,
          );
          return {
            batchId: input.batchId,
            status: "ACCEPTED" as const,
            idempotent: false,
            written,
            acceptedExisting,
            checkpoint: { state: "ACCEPTED", lastOrdinal },
          };
        });
      } catch (error) {
        if (!writeStarted) throw error;
        await rows(
          sql`UPDATE intake_batches SET status = 'FAILED', checkpoint = ${JSON.stringify({ state: "FAILED", lastOrdinal })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
        );
        await audit(
          tenantId,
          input.batchId,
          user.id,
          "CANONICAL_WRITE_FAILED",
          {
            lastOrdinal,
            code:
              error instanceof TRPCError
                ? error.code
                : "CANONICAL_WRITE_FAILED",
          },
        ).catch(() => undefined);
        throw error;
      }
    }),

  reconcile: protectedProcedure
    .input(z.object({ batchId: z.string().trim().min(1).max(96) }))
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      const batch = (await getBatch(tenantId, input.batchId)) as {
        status: string;
      };
      if (!["DRY_RUN_COMPLETE", "ACCEPTED"].includes(batch.status))
        throw new TRPCError({
          code: "CONFLICT",
          message: "BATCH_NOT_READY_FOR_RECONCILIATION",
        });
      const counts = await rows<{
        source: number;
        valid: number;
        mapping: number;
        quarantined: number;
        target: number;
        accepted: number;
      }>(
        sql`SELECT COUNT(*)::int AS source, COUNT(*) FILTER (WHERE status = 'VALID')::int AS valid, COUNT(*) FILTER (WHERE status = 'NEEDS_MAPPING')::int AS mapping, COUNT(*) FILTER (WHERE status = 'QUARANTINED')::int AS quarantined, COUNT(*) FILTER (WHERE status = 'WRITTEN')::int AS target, COUNT(*) FILTER (WHERE status = 'ACCEPTED')::int AS accepted FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      const c = counts[0] ?? {
        source: 0,
        valid: 0,
        mapping: 0,
        quarantined: 0,
        target: 0,
        accepted: 0,
      };
      const accounted =
        c.valid + c.mapping + c.quarantined + c.target + c.accepted;
      const status =
        batch.status === "ACCEPTED" &&
        c.mapping === 0 &&
        c.valid === 0 &&
        c.source === c.quarantined + c.target + c.accepted
          ? "PASS"
          : c.source === accounted
            ? "PENDING"
            : "FAIL";
      const reconciliationId = `RECON-${randomUUID()}`;
      const variance = {
        unaccounted: c.source - accounted,
        needsMapping: c.mapping,
        notApplied: c.valid,
        acceptedExisting: c.accepted,
      };
      await rows(sql`INSERT INTO intake_reconciliation_runs (reconciliation_id, tenant_id, batch_id, source_count, valid_count, quarantined_count, target_count, source_totals, target_totals, variance, status, created_by)
        VALUES (${reconciliationId}, ${tenantId}, ${input.batchId}, ${c.source}, ${c.valid}, ${c.quarantined}, ${c.target}, ${JSON.stringify({ records: c.source })}::jsonb, ${JSON.stringify({ canonicalWrites: c.target })}::jsonb, ${JSON.stringify(variance)}::jsonb, ${status}, ${user.id})`);
      await rows(
        sql`UPDATE intake_batches SET reconciliation_summary = ${JSON.stringify({ reconciliationId, status, counts: c, variance })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
      );
      await audit(tenantId, input.batchId, user.id, "RECONCILIATION_RUN", {
        reconciliationId,
        status,
        counts: c,
        variance,
      });
      return { reconciliationId, status, counts: c, variance };
    }),

  rollbackBatch: protectedProcedure
    .input(
      z.object({
        batchId: z.string().trim().min(1).max(96),
        reason: z.string().trim().min(3).max(1_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = requireOwner(ctx);
      const tenantId = resolveTenantId(ctx.user as any);
      const database = await getDb();
      if (!database)
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "DATABASE_UNAVAILABLE",
        });

      return database.transaction(async (tx) => {
        const executor = tx as unknown as SqlExecutor;
        const [batch] = await rows<{ status: string }>(
          sql`
          SELECT status FROM intake_batches
          WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}
          FOR UPDATE`,
          executor,
        );
        if (!batch)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "BATCH_NOT_FOUND",
          });
        if (batch.status === "ROLLED_BACK") {
          return {
            batchId: input.batchId,
            status: "ROLLED_BACK" as const,
            idempotent: true,
            rolledBackRecords: 0,
          };
        }

        const ownedWrites = await rows<{
          target_entity_type: string;
          target_entity_id: number;
        }>(
          sql`
          SELECT target_entity_type, target_entity_id
          FROM intake_canonical_writes
          WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND rolled_back_at IS NULL
          ORDER BY id DESC
          FOR UPDATE`,
          executor,
        );
        let canonicalDeleted = 0;
        for (const write of ownedWrites) {
          if (
            !(await deleteCanonicalRecord(
              executor,
              tenantId,
              write.target_entity_type,
              Number(write.target_entity_id),
            ))
          ) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "CANONICAL_ROW_CHANGED_OR_MISSING",
            });
          }
          canonicalDeleted += 1;
        }
        if (ownedWrites.length) {
          await rows(
            sql`UPDATE intake_canonical_writes SET rolled_back_at = ${Date.now()}, rolled_back_by = ${user.id} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND rolled_back_at IS NULL`,
            executor,
          );
        }
        const result = await rows<{ count: number }>(
          sql`WITH changed AS (UPDATE intake_staging_records SET status = 'ROLLED_BACK', processed_at = ${Date.now()}, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} AND status <> 'ROLLED_BACK' RETURNING id) SELECT COUNT(*)::int AS count FROM changed`,
          executor,
        );
        await rows(
          sql`UPDATE intake_batches SET status = 'ROLLED_BACK', rolled_back_by = ${user.id}, rolled_back_at = ${Date.now()}, checkpoint = ${JSON.stringify({ state: "ROLLED_BACK" })}::jsonb, updated_at = ${Date.now()} WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId}`,
          executor,
        );
        await audit(
          tenantId,
          input.batchId,
          user.id,
          "BATCH_ROLLED_BACK",
          {
            reason: input.reason,
            stagingRecords: result[0]?.count ?? 0,
            canonicalWrites: canonicalDeleted,
          },
          executor,
        );
        return {
          batchId: input.batchId,
          status: "ROLLED_BACK" as const,
          idempotent: false,
          rolledBackRecords: result[0]?.count ?? 0,
        };
      });
    }),

  sectorReadiness: platformOwnerProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const result = [];
    for (const sectorCode of SECTORS) {
      const counts = await rows<{
        batch_count: number;
        accepted_count: number;
        latest_batch_at: number | null;
      }>(sql`
        SELECT COUNT(*)::int AS batch_count,
               COUNT(*) FILTER (WHERE status = 'ACCEPTED')::int AS accepted_count,
               MAX(created_at)::bigint AS latest_batch_at
        FROM intake_batches
        WHERE tenant_id = ${tenantId} AND sector_code = ${sectorCode}
      `);
      const mapping = await rows<{ rule_count: number }>(sql`
        SELECT COUNT(*)::int AS rule_count
        FROM intake_mapping_rules
        WHERE tenant_id = ${tenantId} AND sector_code = ${sectorCode} AND is_active = true
      `);
      const c = counts[0] ?? {
        batch_count: 0,
        accepted_count: 0,
        latest_batch_at: null,
      };
      result.push({
        sectorCode,
        contractEntities: sectorContracts(sectorCode).map(
          (contract) => contract.entityType,
        ),
        batchCount: c.batch_count,
        acceptedBatchCount: c.accepted_count,
        activeMappingRuleCount: mapping[0]?.rule_count ?? 0,
        latestBatchAt: c.latest_batch_at,
        connectionState:
          c.batch_count === 0
            ? ("NO_CLIENT_BATCH" as const)
            : c.accepted_count > 0
              ? ("VERIFIED_BATCH_PRESENT" as const)
              : ("STAGED_OR_REVIEW_REQUIRED" as const),
      });
    }
    return { tenantId, sectors: result };
  }),

  getBatchStatus: protectedProcedure
    .input(z.object({ batchId: z.string().trim().min(1).max(96) }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const batch = await getBatch(tenantId, input.batchId);
      const counts = await rows<{ status: string; count: number }>(
        sql`SELECT status, COUNT(*)::int AS count FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${input.batchId} GROUP BY status ORDER BY status`,
      );
      return { batch, recordCounts: counts };
    }),
});
