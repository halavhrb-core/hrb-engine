import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import {
  coldChainProfileContract,
  deliveryEvidenceContract,
  groceryPaymentContract,
  logisticsContract,
  tripEventContract,
} from "../ingestion/contracts";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;
const tenantId = `ingestion-complete-${Date.now().toString(36)}`;
const batchIds: string[] = [];
let db: Awaited<ReturnType<typeof import("../db").getDb>>;

function ctx() {
  return {
    user: {
      id: 75_001,
      openId: "ingestion-complete-owner",
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

async function runBatch(
  sectorCode: "GROCERY" | "LOGISTICS",
  sourceId: string,
  rules: readonly {
    entityType: string;
    sourceField: string;
    targetField: string;
    transformCode?: "IDENTITY" | "TRIM" | "UPPERCASE" | "LOWERCASE" | "NUMBER";
    isRequired?: boolean;
  }[],
  records: {
    recordOrdinal: number;
    externalId: string;
    entityType: string;
    rawPayload: Record<string, unknown>;
  }[],
) {
  const { ingestionCoreRouter } = await import("./ingestionCore");
  const caller = ingestionCoreRouter.createCaller(ctx() as never);
  const batch = await caller.startBatch({
    sectorCode,
    sourceId,
    expectedRecordCount: records.length,
  });
  batchIds.push(batch.batchId);
  await caller.configureMapping({ sectorCode, rules: [...rules] });
  await caller.stageRecords({ batchId: batch.batchId, records });
  const dryRun = await caller.dryRun({ batchId: batch.batchId });
  expect(dryRun.report).toMatchObject({
    staged: records.length,
    valid: records.length,
    needsMapping: 0,
    quarantined: 0,
    readyForHumanApproval: true,
  });
  const applied = await caller.applyBatch({
    batchId: batch.batchId,
    humanApprovalReference: `SYNTHETIC-COMPLETE-${sectorCode}`,
  });
  expect(applied).toMatchObject({
    status: "ACCEPTED",
    written: records.length,
  });
  const reconciliation = await caller.reconcile({ batchId: batch.batchId });
  expect(reconciliation.status).toBe("PASS");
  const rollback = await caller.rollbackBatch({
    batchId: batch.batchId,
    reason: `اختبار اكتمال ${sectorCode}`,
  });
  expect(rollback).toMatchObject({
    status: "ROLLED_BACK",
    rolledBackRecords: records.length,
  });
}

d("ingestion core — sector completeness entities", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const batchId of batchIds) {
      await db.execute(
        sql`DELETE FROM intake_audit_log WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_canonical_writes WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_reconciliation_runs WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_staging_records WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_batches WHERE tenant_id = ${tenantId} AND batch_id = ${batchId}`,
      );
    }
    await db.execute(
      sql`DELETE FROM intake_mapping_rules WHERE tenant_id = ${tenantId}`,
    );
  }, 60_000);

  it("accepts and rolls back a grocery payment through the shared core", async () => {
    await runBatch(
      "GROCERY",
      "synthetic://completeness/payment",
      groceryPaymentContract.mappingRules,
      [
        {
          recordOrdinal: 1,
          externalId: "PAY-SYN-001",
          entityType: "PAYMENT",
          rawPayload: {
            externalId: "PAY-SYN-001",
            amount: 50.25,
            paymentMethod: "card",
            paymentStatus: "paid",
            paidAt: 1_785_000_000_000,
          },
        },
      ],
    );
  }, 60_000);

  it("accepts and rolls back shipment, event, cold-chain and delivery evidence in one tenant-scoped logistics batch", async () => {
    const reference = await db!.execute(sql`INSERT INTO shipments
      (tenant_id, trackingnumber, origin_city, destination_city, status)
      VALUES (${tenantId}, ${`REFERENCE-${Date.now().toString(36)}`}, 'الرياض', 'جدة', 'draft')
      RETURNING id`);
    const referenceShipmentId = Number(
      (reference.rows[0] as { id: number }).id,
    );
    const rules = [
      ...logisticsContract.mappingRules,
      ...tripEventContract.mappingRules,
      ...coldChainProfileContract.mappingRules,
      ...deliveryEvidenceContract.mappingRules,
    ];
    try {
      await runBatch("LOGISTICS", "synthetic://completeness/logistics", rules, [
        {
          recordOrdinal: 1,
          externalId: "SHIP-SYN-001",
          entityType: "SHIPMENT",
          rawPayload: {
            trackingNumber: `COMPLETE-${Date.now().toString(36)}`,
            originCity: "الرياض",
            destinationCity: "جدة",
            weight: 100,
            value: 5000,
            piecesCount: 2,
          },
        },
        {
          recordOrdinal: 2,
          externalId: "EVENT-SYN-001",
          entityType: "TRIP_EVENT",
          rawPayload: {
            eventType: "DEPARTED",
            occurredAt: 1_785_000_000_000,
            eventCode: "DEP-01",
          },
        },
        {
          recordOrdinal: 3,
          externalId: "COLD-SYN-001",
          entityType: "COLD_CHAIN_PROFILE",
          rawPayload: {
            shipmentId: referenceShipmentId,
            minTemperatureC: -18,
            maxTemperatureC: -10,
            sensorReference: "SENSOR-SYN-001",
          },
        },
        {
          recordOrdinal: 4,
          externalId: "POD-SYN-001",
          entityType: "DELIVERY_EVIDENCE",
          rawPayload: {
            shipmentId: referenceShipmentId,
            evidenceType: "PHOTO",
            evidenceReference: `POD-${Date.now().toString(36)}`,
            capturedAt: 1_785_000_000_000,
          },
        },
      ]);
    } finally {
      await db!.execute(
        sql`DELETE FROM shipments WHERE tenant_id = ${tenantId} AND id = ${referenceShipmentId}`,
      );
    }
  }, 60_000);

  it("rejects a cross-tenant shipment foreign id without leaving a partial write", async () => {
    const otherTenantId = `${tenantId}-other`.slice(0, 63);
    const foreign = await db!.execute(sql`INSERT INTO shipments
      (tenant_id, trackingnumber, origin_city, destination_city, status)
      VALUES (${otherTenantId}, ${`FOREIGN-${Date.now().toString(36)}`}, 'الدمام', 'الخبر', 'draft')
      RETURNING id`);
    const foreignShipmentId = Number((foreign.rows[0] as { id: number }).id);
    const { ingestionCoreRouter } = await import("./ingestionCore");
    const caller = ingestionCoreRouter.createCaller(ctx() as never);
    const batch = await caller.startBatch({
      sectorCode: "LOGISTICS",
      sourceId: "synthetic://completeness/cross-tenant-reference",
      expectedRecordCount: 1,
    });
    batchIds.push(batch.batchId);
    await caller.configureMapping({
      sectorCode: "LOGISTICS",
      rules: [...coldChainProfileContract.mappingRules],
    });
    await caller.stageRecords({
      batchId: batch.batchId,
      records: [
        {
          recordOrdinal: 1,
          externalId: "COLD-CROSS-TENANT",
          entityType: "COLD_CHAIN_PROFILE",
          rawPayload: {
            shipmentId: foreignShipmentId,
            minTemperatureC: -18,
            maxTemperatureC: -10,
            sensorReference: "SENSOR-CROSS-TENANT",
          },
        },
      ],
    });
    await caller.dryRun({ batchId: batch.batchId });

    try {
      await expect(
        caller.applyBatch({
          batchId: batch.batchId,
          humanApprovalReference: "SYNTHETIC-CROSS-TENANT-REJECTION",
        }),
      ).rejects.toThrow("SHIPMENT_REFERENCE_NOT_FOUND");
      const profiles = await db!
        .execute(sql`SELECT count(*)::int AS count FROM cold_chain_profiles
        WHERE tenant_id = ${tenantId} AND shipment_id = ${foreignShipmentId}`);
      expect(Number((profiles.rows[0] as { count: number }).count)).toBe(0);
      await caller.rollbackBatch({
        batchId: batch.batchId,
        reason: "تنظيف اختبار العلاقة العابرة",
      });
    } finally {
      await db!.execute(
        sql`DELETE FROM shipments WHERE tenant_id = ${otherTenantId} AND id = ${foreignShipmentId}`,
      );
    }
  }, 60_000);
});
