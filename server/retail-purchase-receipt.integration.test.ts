import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "./db";
import { retailPurchaseWorkflowRouter } from "./routers/retailPurchaseWorkflow";

const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;

suite("retail goods receipt partial delivery and idempotency", () => {
  const suffix = randomUUID().slice(0, 8);
  const tenantId = `receipt-it-${suffix}`;
  const openId = `receipt-cashier-${suffix}`;
  const requestId = randomUUID();
  const authorizationId = randomUUID();
  let userId = 0;
  let branchId = 0;
  let warehouseId = 0;
  let itemId = 0;
  let requestLineId = 0;
  let caller: ReturnType<typeof retailPurchaseWorkflowRouter.createCaller>;
  let accountantCaller: ReturnType<typeof retailPurchaseWorkflowRouter.createCaller>;
  let firstIdempotencyKey = "";
  let firstReceiptId = "";

  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(databaseUrl).pathname)) {
      throw new Error("Disposable database required");
    }
    const db = await getDb();
    if (!db) throw new Error("Disposable PostgreSQL unavailable");

    await db.execute(sql`INSERT INTO tenants(id,name,plan,is_active) VALUES (${tenantId},'Receipt Integration','starter',true)`);
    await db.execute(sql`
      INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence)
      VALUES (${tenantId},'Receipt Integration','VERIFIED',now(),'integration-test','{}'::jsonb)
    `);
    await db.execute(sql`
      INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew)
      VALUES (${tenantId},'STARTER','ACTIVE',now(),false)
    `);
    await db.execute(sql`
      INSERT INTO legal_data_admissions
        (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,
         incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence)
      VALUES (${tenantId},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'test',now(),'{}'::jsonb)
    `);
    const user = await db.execute(sql`
      INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
      VALUES (${openId},'Receipt Cashier','integration-test','user',${tenantId},'active') RETURNING id
    `);
    userId = Number(user.rows[0].id);
    await db.execute(sql`
      INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
      VALUES (${openId},${tenantId},'cashier_buyer','active')
    `);
    const branch = await db.execute(sql`
      INSERT INTO branches(tenant_id,code,name,is_active) VALUES (${tenantId},${`B-${suffix}`},'Receipt Branch',true) RETURNING id
    `);
    branchId = Number(branch.rows[0].id);
    const warehouse = await db.execute(sql`
      INSERT INTO warehouses(tenant_id,name,code,branch_id,is_active)
      VALUES (${tenantId},'Receipt Warehouse',${`W-${suffix}`},${branchId},true) RETURNING id
    `);
    warehouseId = Number(warehouse.rows[0].id);
    const item = await db.execute(sql`
      INSERT INTO inventory_items(tenant_id,warehouse_id,branch_id,sku,name,quantity,unit_cost,is_active)
      VALUES (${tenantId},${warehouseId},${branchId},${`SKU-${suffix}`},'Receipt Item',0,10,true) RETURNING id
    `);
    itemId = Number(item.rows[0].id);
    await db.execute(sql`
      INSERT INTO retail_owner_authorizations
        (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,state,requested_amount,amount_limit,reason,expires_at)
      VALUES (${authorizationId},${tenantId},'PURCHASE_REQUEST',${requestId},${userId},'APPROVED',100,100,'integration',now()+interval '1 hour')
    `);
    await db.execute(sql`
      INSERT INTO retail_purchase_requests
        (request_id,tenant_id,request_number,branch_id,warehouse_id,requested_by,requested_amount,reason,status,owner_authorization_id)
      VALUES (${requestId},${tenantId},${`PO-${suffix}`},${branchId},${warehouseId},${userId},100,'integration','APPROVED',${authorizationId})
    `);
    const line = await db.execute(sql`
      INSERT INTO retail_purchase_request_lines
        (tenant_id,request_id,item_id,description,requested_quantity,expected_unit_cost)
      VALUES (${tenantId},${requestId},${itemId},'Receipt Item',10,10) RETURNING line_id
    `);
    requestLineId = Number(line.rows[0].line_id);
    await db.execute(sql`
      INSERT INTO retail_user_access_scopes
        (scope_id,tenant_id,user_open_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit,granted_by)
      VALUES (${randomUUID()},${tenantId},${openId},'CASHIER_BUYER',${branchId},${warehouseId},'POS-IT',
              '["BRANCH_OPERATIONS_READ","REQUEST_PURCHASE","RECEIVE_PURCHASE"]'::jsonb,100,${userId})
    `);

    caller = retailPurchaseWorkflowRouter.createCaller({
      user: { id: userId, openId, tenantId, tenantRole: "cashier_buyer", role: "user", status: "active" },
    } as never);
    const accountantOpenId = `receipt-accountant-${suffix}`;
    const account = await db.execute(sql`
      INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
      VALUES (${accountantOpenId},'Receipt Accountant','integration-test','user',${tenantId},'active') RETURNING id
    `);
    const accountantId = Number(account.rows[0].id);
    await db.execute(sql`
      INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
      VALUES (${accountantOpenId},${tenantId},'central_accountant','active')
    `);
    await db.execute(sql`
      INSERT INTO retail_user_access_scopes
        (scope_id,tenant_id,user_open_id,role_key,branch_id,warehouse_id,permitted_actions,request_limit,granted_by)
      VALUES (${randomUUID()},${tenantId},${accountantOpenId},'CENTRAL_ACCOUNTANT',${branchId},${warehouseId},
              '["MATCH_INVOICE","REQUEST_PAYMENT"]'::jsonb,100,${userId})
    `);
    accountantCaller = retailPurchaseWorkflowRouter.createCaller({
      user: { id: accountantId, openId: accountantOpenId, tenantId, tenantRole: "central_accountant", role: "user", status: "active" },
    } as never);
  });

  it("serializes a concurrent 3/10 receipt and deduplicates the retry", async () => {
    const key = randomUUID();
    firstIdempotencyKey = key;
    const input = {
      requestId,
      supplierInvoiceRef: `INV-A-${suffix}`,
      idempotencyKey: key,
      lines: [{ requestLineId, quantity: 3, actualUnitCost: 10 }],
    };
    const [a, b] = await Promise.all([
      caller.recordGoodsReceipt(input),
      caller.recordGoodsReceipt(input),
    ]);
    expect(new Set([a.receiptId, b.receiptId]).size).toBe(1);
    firstReceiptId = a.receiptId;
    expect([a.deduplicated, b.deduplicated].sort()).toEqual([false, true]);

    const db = (await getDb())!;
    const state = await db.execute(sql`
      SELECT p.status,l.received_quantity,
        (SELECT count(*)::int FROM retail_goods_receipts r WHERE r.tenant_id=${tenantId} AND r.request_id=${requestId}) AS receipt_count
      FROM retail_purchase_requests p
      JOIN retail_purchase_request_lines l ON l.tenant_id=p.tenant_id AND l.request_id=p.request_id
      WHERE p.tenant_id=${tenantId} AND p.request_id=${requestId}
    `);
    expect(state.rows[0]).toMatchObject({ status: "PARTIALLY_RECEIVED", received_quantity: "3.000", receipt_count: 1 });
  });

  it("rejects replay of the same key with a changed quantity without mutating records", async () => {
    await expect(caller.recordGoodsReceipt({
      requestId,
      supplierInvoiceRef: `INV-A-${suffix}`,
      idempotencyKey: firstIdempotencyKey,
      lines: [{ requestLineId, quantity: 2, actualUnitCost: 10 }],
    })).rejects.toMatchObject({ code: "CONFLICT" });
    const db = (await getDb())!;
    const count = await db.execute(sql`
      SELECT count(*)::int AS count FROM retail_goods_receipts
      WHERE tenant_id=${tenantId} AND request_id=${requestId}
    `);
    expect(Number(count.rows[0].count)).toBe(1);
  });

  it("rejects duplicate input lines and 8/10 over-receipt, then accepts the remaining 7/10", async () => {
    await expect(caller.recordGoodsReceipt({
      requestId,
      supplierInvoiceRef: `INV-DUP-${suffix}`,
      idempotencyKey: randomUUID(),
      lines: [
        { requestLineId, quantity: 1, actualUnitCost: 10 },
        { requestLineId, quantity: 1, actualUnitCost: 10 },
      ],
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(caller.recordGoodsReceipt({
      requestId,
      supplierInvoiceRef: `INV-OVER-${suffix}`,
      idempotencyKey: randomUUID(),
      lines: [{ requestLineId, quantity: 8, actualUnitCost: 0 }],
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    const final = await caller.recordGoodsReceipt({
      requestId,
      supplierInvoiceRef: `INV-B-${suffix}`,
      idempotencyKey: randomUUID(),
      lines: [{ requestLineId, quantity: 7, actualUnitCost: 10 }],
    });
    expect(final.deduplicated).toBe(false);

    const db = (await getDb())!;
    const state = await db.execute(sql`
      SELECT p.status,l.received_quantity,
        (SELECT count(*)::int FROM retail_goods_receipts r WHERE r.tenant_id=${tenantId} AND r.request_id=${requestId}) AS receipt_count
      FROM retail_purchase_requests p
      JOIN retail_purchase_request_lines l ON l.tenant_id=p.tenant_id AND l.request_id=p.request_id
      WHERE p.tenant_id=${tenantId} AND p.request_id=${requestId}
    `);
    expect(state.rows[0]).toMatchObject({ status: "RECEIVED", received_quantity: "10.000", receipt_count: 2 });
  });

  it("applies matched inventory only once under two concurrent accountant requests", async () => {
    const results = await Promise.allSettled([
      accountantCaller.matchGoodsReceipt({ receiptId: firstReceiptId, decision: "MATCH" }),
      accountantCaller.matchGoodsReceipt({ receiptId: firstReceiptId, decision: "MATCH" }),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    const db = (await getDb())!;
    const state = await db.execute(sql`
      SELECT i.quantity, r.status,
             (SELECT count(*)::int FROM inventory_movements m
              WHERE m.tenant_id=${tenantId} AND m.reference=${firstReceiptId}) AS movement_count
      FROM inventory_items i
      JOIN retail_goods_receipt_lines l ON l.tenant_id=i.tenant_id AND l.request_line_id=${requestLineId}
      JOIN retail_goods_receipts r ON r.tenant_id=l.tenant_id AND r.receipt_id=l.receipt_id
      WHERE i.tenant_id=${tenantId} AND i.id=${itemId} AND r.receipt_id=${firstReceiptId}
    `);
    expect(state.rows).toHaveLength(1);
    expect(Number(state.rows[0].quantity)).toBe(3);
    expect(state.rows[0].status).toBe("MATCHED");
    expect(Number(state.rows[0].movement_count)).toBe(1);
  });
});
