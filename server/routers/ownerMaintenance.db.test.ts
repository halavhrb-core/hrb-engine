import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { ownerMaintenanceRouter } from "./ownerMaintenance";
const d = process.env.DATABASE_URL ? describe : describe.skip;
const suffix = Date.now().toString(36);
const A = `maintenance-a-${suffix}`, B = `maintenance-b-${suffix}`;
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let branchA: number, branchB: number, assetId: string, planId: string;
function caller(tenantId: string, id: number) { return ownerMaintenanceRouter.createCaller({ user: { id, openId: `maintenance:${id}`, role: "admin", tenantId, status: "active" } } as never); }
d("owner preventive maintenance PostgreSQL proof", () => {
  beforeAll(async () => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "88991,88992");
    const connection = await getDb(); if (!connection) throw new Error("test database unavailable"); db = connection;
    for (const tenant of [A,B]) {
      await db.execute(sql`INSERT INTO tenants(id,name,plan,is_active) VALUES(${tenant},${tenant},'full_platform',true)`);
      await db.execute(sql`INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES(${tenant},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'synthetic-maintenance-test',now(),'{}'::jsonb)`);
      await db.execute(sql`INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status) VALUES(${tenant},'Synthetic maintenance tenant','VERIFIED')`);
      await db.execute(sql`INSERT INTO tenant_subscriptions(tenant_id,status) VALUES(${tenant},'ACTIVE')`);
      const branch = await db.execute(sql`INSERT INTO branches(tenant_id,name,is_active) VALUES(${tenant},'Synthetic maintenance site',true) RETURNING id`);
      if (tenant === A) branchA = Number(branch.rows[0].id); else branchB = Number(branch.rows[0].id);
    }
  });
  afterAll(async () => {
    if (db) for (const tenant of [A,B]) {
      await db.execute(sql`DELETE FROM factory_maintenance_work_orders WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM factory_maintenance_plans WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM factory_maintenance_assets WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenant}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenant}`);
    }
    vi.unstubAllEnvs();
  });
  it("has the recovered additive schema", async () => {
    expect(await caller(A,88991).readiness()).toMatchObject({ assets: true, plans: true, orders: true, customerVisible: false });
  });
  it("creates an asset only at the caller's site and isolates lists", async () => {
    await expect(caller(A,88991).createAsset({ branchId: branchB, assetCode: "CROSS", name: "Cross site" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    assetId = (await caller(A,88991).createAsset({ branchId: branchA, assetCode: "SYN-001", name: "Synthetic compressor" })).id;
    expect(await caller(A,88991).listAssets()).toHaveLength(1);
    expect(await caller(B,88992).listAssets()).toHaveLength(0);
  });
  it("rejects cross-tenant plans and creates a due plan", async () => {
    await expect(caller(B,88992).createPlan({ assetId, name: "Cross plan", frequencyDays: 30, nextDueDate: "2026-01-01" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    planId = (await caller(A,88991).createPlan({ assetId, name: "Synthetic inspection", frequencyDays: 30, nextDueDate: "2026-01-01" })).id;
    expect(await caller(A,88991).listPlans()).toHaveLength(1);
  });
  it("deduplicates concurrently generated due orders", async () => {
    const result = await Promise.all([caller(A,88991).generateDue(),caller(A,88991).generateDue()]);
    expect(result.reduce((sum,item) => sum+item.created,0)).toBe(1);
    expect(await caller(A,88991).generateDue()).toEqual({ created: 0 });
    expect(await caller(B,88992).listWorkOrders({ limit: 100 })).toHaveLength(0);
  });
  it("guards transitions and advances the due date on completion", async () => {
    const orders = await caller(A,88991).listWorkOrders({ limit: 100 }); const id = String(orders[0].id);
    await expect(caller(B,88992).startWorkOrder({ id })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await caller(A,88991).startWorkOrder({ id });
    await caller(A,88991).completeWorkOrder({ id, note: "Synthetic completion" });
    await expect(caller(A,88991).completeWorkOrder({ id })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const plan = await db.execute(sql`SELECT next_due_date > current_date AS advanced FROM factory_maintenance_plans WHERE tenant_id=${A} AND id=${planId}::uuid`);
    expect(plan.rows[0].advanced).toBe(true);
    expect((await caller(A,88991).summary()).openOrders).toBe(0);
  });
});
