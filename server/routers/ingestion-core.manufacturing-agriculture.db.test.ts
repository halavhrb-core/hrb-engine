import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import type { TrpcContext } from "../_core/context";
import { getDb } from "../db";
import { appRouter } from "../routers";
import {
  cropCycleContract,
  farmFieldContract,
  manufacturingProductContract,
  productionBatchContract,
} from "../ingestion/contracts";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

function owner(id: number, tenantId: string): User {
  const now = new Date();
  return {
    id,
    openId: `sector-owner-${id}`,
    name: "Sector Intake Owner",
    email: `sector-owner-${id}@example.invalid`,
    loginMethod: "integration-test",
    role: "admin",
    tenantId,
    status: "active",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    oauthProvider: null,
    oauthProviderId: null,
  };
}
function context(actor: User): TrpcContext {
  return {
    user: actor,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

async function configure(
  caller: ReturnType<typeof appRouter.createCaller>,
  sectorCode: "MANUFACTURING" | "AGRICULTURE",
  contracts: readonly { mappingRules: readonly any[] }[],
) {
  await caller.ingestion.configureMapping({
    sectorCode,
    rules: contracts.flatMap((contract) => contract.mappingRules),
  });
}

describeDb("INGESTION CORE — manufacturing and agriculture contracts", () => {
  let db: Database | null = null;
  let tenantId = "";
  let actor: User | null = null;
  const priorOwners = process.env.PLATFORM_OWNER_USER_IDS;

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
    tenantId = `sector-intake-${suffix}`.slice(0, 63);
    await db.execute(
      sql`INSERT INTO tenants (id, name, plan, is_active) VALUES (${tenantId}, 'Sector Intake Test', 'starter', true)`,
    );
    const created =
      await db.execute(sql`INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`sector-owner-${suffix}`}, 'Sector Intake Owner', ${`sector-owner-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantId}, 'active') RETURNING id`);
    actor = owner(Number((created.rows[0] as { id: number }).id), tenantId);
    process.env.PLATFORM_OWNER_USER_IDS = String(actor.id);
    await db.execute(sql`INSERT INTO tenant_registrations (tenant_id, legal_name, verification_status, verified_at, verified_by)
      VALUES (${tenantId}, 'Synthetic Sector Intake Tenant', 'VERIFIED', now(), 'integration-test')`);
    await db.execute(sql`INSERT INTO tenant_subscriptions (tenant_id, status, activated_at)
      VALUES (${tenantId}, 'ACTIVE', now())`);
    await db.execute(sql`INSERT INTO legal_data_admissions
      (tenant_id, status, isolation_revision, privacy_notice_version, dpa_version,
       retention_policy_version, incident_response_version, data_residency_reviewed,
       approved_by, approved_at)
      VALUES (${tenantId}, 'APPROVED', 'SYNTHETIC-ISO-V1', 'SYNTHETIC-PN-V1',
       'SYNTHETIC-DPA-V1', 'SYNTHETIC-RET-V1', 'SYNTHETIC-IR-V1', true,
       'integration-test', now())`);
  });

  afterAll(async () => {
    if (db && actor) {
      await db.execute(
        sql`DELETE FROM intake_canonical_writes WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_staging_records WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_mapping_rules WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_audit_log WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_reconciliation_runs WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM intake_batches WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM production_batches WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM manufacturing_products WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM crop_cycles WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM farm_fields WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(
        sql`DELETE FROM tenant_registrations WHERE tenant_id = ${tenantId}`,
      );
      await db.execute(sql`DELETE FROM users WHERE id = ${actor.id}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    if (priorOwners === undefined) delete process.env.PLATFORM_OWNER_USER_IDS;
    else process.env.PLATFORM_OWNER_USER_IDS = priorOwners;
  });

  it("imports manufacturing product and production batch only after dry-run and human approval, then rolls back batch-owned rows", async () => {
    const caller = appRouter.createCaller(context(actor!));
    await configure(caller, "MANUFACTURING", [
      manufacturingProductContract,
      productionBatchContract,
    ]);
    const batch = await caller.ingestion.startBatch({
      sectorCode: "MANUFACTURING",
      sourceId: "synthetic-manufacturing-v1",
      expectedRecordCount: 2,
    });
    await caller.ingestion.stageRecords({
      batchId: batch.batchId,
      records: [
        {
          recordOrdinal: 1,
          externalId: "product-001",
          entityType: "MANUFACTURING_PRODUCT",
          rawPayload: {
            sku: "oud-001",
            name: "بخور عود تجريبي",
            category: "oud",
            unit: "box",
          },
        },
        {
          recordOrdinal: 2,
          externalId: "batch-001",
          entityType: "PRODUCTION_BATCH",
          rawPayload: {
            batchCode: "batch-001",
            productSku: "oud-001",
            plannedQuantity: 100,
            producedQuantity: 0,
            status: "planned",
          },
        },
      ],
    });
    const dryRun = await caller.ingestion.dryRun({ batchId: batch.batchId });
    expect(dryRun.report).toMatchObject({
      valid: 2,
      quarantined: 0,
      readyForHumanApproval: true,
    });
    const applied = await caller.ingestion.applyBatch({
      batchId: batch.batchId,
      humanApprovalReference: "TEST-MANUFACTURING-HUMAN-APPROVAL",
    });
    expect(applied.written).toBe(2);
    expect(
      (await caller.ingestion.reconcile({ batchId: batch.batchId })).status,
    ).toBe("PASS");
    const rollback = await caller.ingestion.rollbackBatch({
      batchId: batch.batchId,
      reason: "test rollback",
    });
    expect(rollback.rolledBackRecords).toBe(2);
  });

  it("keeps the mounted ingestion API closed when legal-data admission is absent", async () => {
    const blockedTenant = `blocked-${Date.now()}`.slice(0, 63);
    const blockedActor = owner(98_765, blockedTenant);
    const caller = appRouter.createCaller(context(blockedActor));

    await expect(
      caller.ingestion.startBatch({
        sectorCode: "MANUFACTURING",
        sourceId: "synthetic-blocked-admission",
        expectedRecordCount: 1,
      }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("rolls back every canonical write when a later record in the batch fails", async () => {
    const caller = appRouter.createCaller(context(actor!));
    await configure(caller, "MANUFACTURING", [
      manufacturingProductContract,
      productionBatchContract,
    ]);
    const batch = await caller.ingestion.startBatch({
      sectorCode: "MANUFACTURING",
      sourceId: "synthetic-transaction-rollback",
      expectedRecordCount: 2,
    });
    await caller.ingestion.stageRecords({
      batchId: batch.batchId,
      records: [
        {
          recordOrdinal: 1,
          externalId: "rollback-product",
          entityType: "MANUFACTURING_PRODUCT",
          rawPayload: {
            sku: "rollback-product",
            name: "منتج اختبار الرجوع",
            unit: "piece",
          },
        },
        {
          recordOrdinal: 2,
          externalId: "rollback-batch",
          entityType: "PRODUCTION_BATCH",
          rawPayload: {
            batchCode: "rollback-batch",
            productSku: "missing-product-reference",
            plannedQuantity: 1,
            producedQuantity: 0,
            status: "planned",
          },
        },
      ],
    });
    const dryRun = await caller.ingestion.dryRun({ batchId: batch.batchId });
    expect(dryRun.report).toMatchObject({
      valid: 2,
      readyForHumanApproval: true,
    });

    await expect(
      caller.ingestion.applyBatch({
        batchId: batch.batchId,
        humanApprovalReference: "TEST-ATOMIC-ROLLBACK",
      }),
    ).rejects.toThrow("MANUFACTURING_PRODUCT_REFERENCE_NOT_FOUND");

    const product = await db!
      .execute(sql`SELECT count(*)::int AS count FROM manufacturing_products
      WHERE tenant_id = ${tenantId} AND sku = 'ROLLBACK-PRODUCT'`);
    const writes = await db!
      .execute(sql`SELECT count(*)::int AS count FROM intake_canonical_writes
      WHERE tenant_id = ${tenantId} AND batch_id = ${batch.batchId}`);
    const state = await db!.execute(sql`SELECT status FROM intake_batches
      WHERE tenant_id = ${tenantId} AND batch_id = ${batch.batchId}`);
    expect(Number((product.rows[0] as { count: number }).count)).toBe(0);
    expect(Number((writes.rows[0] as { count: number }).count)).toBe(0);
    expect((state.rows[0] as { status: string }).status).toBe("FAILED");

    await caller.ingestion.rollbackBatch({
      batchId: batch.batchId,
      reason: "تنظيف اختبار الرجوع الذري",
    });
  });

  async function stageCropCycle(rawPayload: Record<string, unknown>) {
    const caller = appRouter.createCaller(context(actor!));
    await configure(caller, "AGRICULTURE", [cropCycleContract]);
    const { batchId } = await caller.ingestion.startBatch({
      sectorCode: "AGRICULTURE", sourceId: "synthetic-farm-rules", expectedRecordCount: 1,
    });
    await caller.ingestion.stageRecords({
      batchId,
      records: [{ recordOrdinal: 1, entityType: "CROP_CYCLE", externalId: batchId, rawPayload }],
    });
    return caller.ingestion.dryRun({ batchId });
  }

  it("normalizes manual entries, blocks reversed dates and rejects deactivated fields at apply", async () => {
    const caller = appRouter.createCaller(context(actor!));
    await db!.execute(sql`UPDATE tenants SET settings = '{"enabledModules":["agriculture"]}' WHERE id = ${tenantId}`);
    const field = await caller.agriculture.createField({ code: " plot-a ", name: "Test Plot" });
    await expect(caller.agriculture.createField({ code: "PLOT-A", name: "Duplicate" }))
      .rejects.toMatchObject({ code: "CONFLICT" });
    const crop = { cropType: "rye", cultivationMode: "SEASONAL" as const, plantedAt: "2026-04-01" };
    const manual = { ...crop, code: " manual-a ", fieldId: field.id };
    const imported = { ...crop, cycleCode: " batch-a ", fieldCode: " Plot-A " };
    const expectedHarvestAt = "2026-03-31";
    await expect(caller.agriculture.createCycle({ ...manual, expectedHarvestAt }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    const invalid = await stageCropCycle({ ...imported, expectedHarvestAt });
    expect(invalid.report).toMatchObject({ valid: 0, quarantined: 1, readyForHumanApproval: false });

    await caller.agriculture.createCycle(manual);
    const valid = await stageCropCycle(imported);
    expect(valid.report).toMatchObject({ valid: 1, readyForHumanApproval: true });
    await db!.execute(sql`UPDATE farm_fields SET is_active=false WHERE tenant_id=${tenantId} AND id=${field.id}`);
    await expect(caller.agriculture.createCycle({ ...manual, code: "new-cycle" }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller.ingestion.applyBatch({
      batchId: valid.batchId, humanApprovalReference: "TEST-FIELD-DEACTIVATED",
    })).rejects.toThrow("FARM_FIELD_REFERENCE_NOT_FOUND");
    const result = await db!.execute(sql`
      SELECT f.field_code, c.cycle_code FROM farm_fields f
      JOIN crop_cycles c ON f.id=c.field_id AND f.tenant_id=c.tenant_id
      WHERE f.tenant_id=${tenantId} AND f.id=${field.id}`);
    expect(result.rows).toEqual([{ field_code: "PLOT-A", cycle_code: "MANUAL-A" }]);
  });

  it("resolves a legacy mixed-case field, then fails closed on ambiguous aliases", async () => {
    const caller = appRouter.createCaller(context(actor!));
    const crop = { fieldCode: "MiXeD", cycleCode: " Legacy-A ", cropType: "rye", cultivationMode: "seasonal" };
    await db!.execute(sql`INSERT INTO farm_fields(tenant_id, field_code, name)
      VALUES (${tenantId}, 'mixed', 'Single')`);
    const first = await stageCropCycle(crop);
    const applied = await caller.ingestion.applyBatch({
      batchId: first.batchId, humanApprovalReference: "TEST-LEGACY",
    });
    expect(applied).toMatchObject({ written: 1 });
    const stored = await db!.execute(sql`SELECT cycle_code FROM crop_cycles
      WHERE tenant_id=${tenantId} AND cycle_code='LEGACY-A'`);
    expect(stored.rows).toHaveLength(1);
    await db!.execute(sql`INSERT INTO farm_fields(tenant_id, field_code, name)
      VALUES (${tenantId}, 'MIXED', 'Ambiguous')`);
    const second = await stageCropCycle({ ...crop, cycleCode: "legacy-b" });
    await expect(caller.ingestion.applyBatch({
      batchId: second.batchId, humanApprovalReference: "TEST-AMBIGUOUS",
    })).rejects.toThrow("AMBIGUOUS_FARM_FIELD");
  });

  it("imports farm field and crop cycle with tenant-local references and rolls back without touching other data", async () => {
    const caller = appRouter.createCaller(context(actor!));
    await configure(caller, "AGRICULTURE", [
      farmFieldContract,
      cropCycleContract,
    ]);
    const batch = await caller.ingestion.startBatch({
      sectorCode: "AGRICULTURE",
      sourceId: "synthetic-agriculture-v1",
      expectedRecordCount: 2,
    });
    await caller.ingestion.stageRecords({
      batchId: batch.batchId,
      records: [
        {
          recordOrdinal: 1,
          externalId: "field-001",
          entityType: "FARM_FIELD",
          rawPayload: {
            fieldCode: "wadi-001",
            name: "حقل تجريبي",
            region: "وادي الدواسر",
            areaHectares: 50,
            irrigationType: "pivot",
          },
        },
        {
          recordOrdinal: 2,
          externalId: "cycle-001",
          entityType: "CROP_CYCLE",
          rawPayload: {
            cycleCode: "rodes-001",
            fieldCode: "wadi-001",
            cropType: "رودس",
            cultivationMode: "continuous",
            plantedAt: "2026-01-01",
            expectedHarvestAt: "2026-03-01",
          },
        },
      ],
    });
    const dryRun = await caller.ingestion.dryRun({ batchId: batch.batchId });
    expect(dryRun.report).toMatchObject({
      valid: 2,
      quarantined: 0,
      readyForHumanApproval: true,
    });
    const applied = await caller.ingestion.applyBatch({
      batchId: batch.batchId,
      humanApprovalReference: "TEST-AGRICULTURE-HUMAN-APPROVAL",
    });
    expect(applied.written).toBe(2);
    expect(
      (await caller.ingestion.reconcile({ batchId: batch.batchId })).status,
    ).toBe("PASS");
    const rollback = await caller.ingestion.rollbackBatch({
      batchId: batch.batchId,
      reason: "test rollback",
    });
    expect(rollback.rolledBackRecords).toBe(2);
  });
});
