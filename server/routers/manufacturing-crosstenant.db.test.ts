import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import type { TrpcContext } from "../_core/context";
import { getDb } from "../db";
import { manufacturingRouter } from "./manufacturing";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const d = process.env.DATABASE_URL ? describe : describe.skip;

const A = "manufacturing-isolation-a";
const B = "manufacturing-isolation-b";

function user(id: number, tenantId: string): User {
  const now = new Date();
  return {
    id,
    openId: `manufacturing-test:${tenantId}`,
    name: tenantId,
    email: `${tenantId}@example.invalid`,
    loginMethod: "integration-test",
    role: "admin",
    tenantId,
    status: "active",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    oauthProvider: null,
    oauthProviderId: null,
  } as unknown as User;
}

function ctx(actor: User): TrpcContext {
  return {
    user: actor,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

d("manufacturing router — cross-tenant PostgreSQL proof", () => {
  let db: Database | null = null;
  let productB = 0;
  let batchB = 0;

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    for (const tenantId of [A, B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active, settings)
        VALUES (
          ${tenantId},
          ${tenantId},
          'full_platform',
          true,
          '{"enterprise":{"enabledModules":["manufacturing"]}}'::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET is_active=true, settings=EXCLUDED.settings
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations
          (tenant_id, legal_name, verification_status, verified_at, verified_by)
        VALUES (${tenantId}, ${tenantId}, 'VERIFIED', now(), 'manufacturing-test')
        ON CONFLICT (tenant_id) DO UPDATE SET
          verification_status='VERIFIED', verified_at=now(), verified_by='manufacturing-test'
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions (tenant_id, status, activated_at)
        VALUES (${tenantId}, 'ACTIVE', now())
        ON CONFLICT (tenant_id) DO UPDATE SET status='ACTIVE', activated_at=now()
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions (
          tenant_id, status, isolation_revision, privacy_notice_version,
          dpa_version, retention_policy_version, incident_response_version,
          data_residency_reviewed, cross_border_processing, approved_by,
          approved_at, evidence
        )
        VALUES (
          ${tenantId}, 'APPROVED', 'MFG-ISO-V1', 'MFG-PN-V1',
          'MFG-DPA-V1', 'MFG-RET-V1', 'MFG-IR-V1',
          true, false, 'manufacturing-test', now(), '{}'::jsonb
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          status='APPROVED',
          isolation_revision='MFG-ISO-V1',
          privacy_notice_version='MFG-PN-V1',
          dpa_version='MFG-DPA-V1',
          retention_policy_version='MFG-RET-V1',
          incident_response_version='MFG-IR-V1',
          data_residency_reviewed=true,
          cross_border_processing=false,
          approved_by='manufacturing-test',
          approved_at=now()
      `);
    }

    await db.execute(sql`
      INSERT INTO manufacturing_products (tenant_id, sku, name, unit)
      VALUES (${A}, 'MFG-A', 'منتج أ', 'box')
    `);
    const pb = await db.execute(sql`
      INSERT INTO manufacturing_products (tenant_id, sku, name, unit)
      VALUES (${B}, 'MFG-B', 'منتج ب', 'box')
      RETURNING id
    `);
    productB = Number(pb.rows[0]?.id);

    const bb = await db.execute(sql`
      INSERT INTO production_batches
        (tenant_id, batch_code, product_id, planned_quantity, produced_quantity, status)
      VALUES (${B}, 'BATCH-B', ${productB}, 100, 10, 'IN_PROGRESS')
      RETURNING id
    `);
    batchB = Number(bb.rows[0]?.id);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [A, B]) {
      await db.execute(sql`DELETE FROM production_batches WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM manufacturing_products WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  }, 60_000);

  it("lists only products and batches from the caller tenant", async () => {
    const a = manufacturingRouter.createCaller(ctx(user(9801, A)) as never);
    const products = await a.listProducts({ search: "", limit: 100 });
    const batches = await a.listBatches({ search: "", limit: 100 });
    expect(products.map((row) => row.sku)).toContain("MFG-A");
    expect(products.map((row) => row.sku)).not.toContain("MFG-B");
    expect(batches.some((row) => row.batchCode === "BATCH-B")).toBe(false);
  });

  it("cannot create a batch against another tenant product", async () => {
    const a = manufacturingRouter.createCaller(ctx(user(9801, A)) as never);
    await expect(a.createBatch({
      batchCode: "CROSS-TENANT",
      productId: productB,
      plannedQuantity: 5,
    })).rejects.toThrow("المنتج غير موجود داخل المؤسسة الحالية");
  });

  it("cannot update another tenant production batch", async () => {
    const a = manufacturingRouter.createCaller(ctx(user(9801, A)) as never);
    await expect(a.updateBatch({
      id: batchB,
      status: "COMPLETED",
      producedQuantity: 100,
    })).rejects.toThrow("دفعة الإنتاج غير موجودة داخل المؤسسة الحالية");

    const check = await db!.execute(sql`
      SELECT status FROM production_batches
      WHERE id=${batchB} AND tenant_id=${B}
    `);
    expect(check.rows[0]?.status).toBe("IN_PROGRESS");
  });

  it("summary is tenant scoped", async () => {
    const a = manufacturingRouter.createCaller(ctx(user(9801, A)) as never);
    const summary = await a.summary();
    expect(summary.productCount).toBe(1);
    expect(summary.batchCount).toBe(0);
  });
});
