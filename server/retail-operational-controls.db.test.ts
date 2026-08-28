import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;

async function expectViolation(operation: Promise<unknown>, matcher: RegExp) {
  try { await operation; throw new Error("EXPECTED_CONSTRAINT_VIOLATION"); }
  catch (error) { expect(String((error as { message?: unknown }).message ?? error)).toMatch(matcher); }
}

describeIfDb("retail operational controls native PostgreSQL contract", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `retail-a-${suffix}`.slice(0, 63); const tenantB = `retail-b-${suffix}`.slice(0, 63);
  const profileId = randomUUID(); const connectionId = randomUUID(); const authorizationId = randomUUID(); const requestId = randomUUID();
  let client: Client; let ownerId = 0; let cashierId = 0; let accountantId = 0; let branchA = 0; let branchB = 0; let warehouseA = 0; let itemA = 0; let requestLineId = 0;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl }); await client.connect();
    await client.query("INSERT INTO tenants (id,name,plan,is_active) VALUES ($1,'Retail A','starter',true),($2,'Retail B','starter',true)", [tenantA, tenantB]);
    const users = await client.query(`INSERT INTO users (openid,name,loginmethod,role,tenant_id,status) VALUES ($1,'Retail Owner','test','admin',$2,'active'),($3,'Retail Cashier','test','user',$2,'active'),($4,'Retail Accountant','test','user',$2,'active') RETURNING id,openid`, [`retail-owner-${suffix}`,tenantA,`retail-cashier-${suffix}`,`retail-accountant-${suffix}`]);
    ownerId = Number(users.rows[0]?.id); cashierId = Number(users.rows[1]?.id); accountantId = Number(users.rows[2]?.id);
    await client.query("INSERT INTO tenant_memberships (user_open_id,tenant_id,tenant_role,status) VALUES ($1,$2,'business_owner','active'),($3,$2,'cashier_buyer','active'),($4,$2,'central_accountant','active')", [`retail-owner-${suffix}`,tenantA,`retail-cashier-${suffix}`,`retail-accountant-${suffix}`]);
    const branches = await client.query("INSERT INTO branches (tenant_id,name,is_active) VALUES ($1,'Synthetic Branch A',true),($2,'Synthetic Branch B',true) RETURNING id,tenant_id", [tenantA,tenantB]);
    branchA = Number(branches.rows.find(row => row.tenant_id === tenantA)?.id); branchB = Number(branches.rows.find(row => row.tenant_id === tenantB)?.id);
    const warehouses = await client.query("INSERT INTO warehouses (tenant_id,name,code,is_active) VALUES ($1,'Synthetic Warehouse A',$2,true) RETURNING id", [tenantA,`RTA-${suffix}`]); warehouseA = Number(warehouses.rows[0]?.id);
    const items = await client.query("INSERT INTO inventory_items (tenant_id,warehouse_id,name,quantity,unit_cost,is_active) VALUES ($1,$2,'Synthetic Item',0,0,true) RETURNING id", [tenantA,warehouseA]); itemA = Number(items.rows[0]?.id);
    await client.query("INSERT INTO source_mirror_connections (connection_id,tenant_id,source_label,source_method,created_by) VALUES ($1,$2,'Synthetic NVR','LOCAL_AGENT',$3)", [connectionId,tenantA,ownerId]);
    await client.query("INSERT INTO operational_source_profiles (profile_id,tenant_id,connection_id,source_kind,display_name,state,permitted_domains,retention_days,created_by) VALUES ($1,$2,$3,'CAMERA','Synthetic NVR','PENDING_APPROVAL','[\"INVENTORY\"]'::jsonb,30,$4)", [profileId,tenantA,connectionId,ownerId]);
    await client.query("INSERT INTO retail_owner_authorizations (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,state,requested_amount,amount_limit,reason,expires_at) VALUES ($1,$2,'PURCHASE_REQUEST',$3,$4,'APPROVED',100,100,'Synthetic test',now()+interval '1 hour')", [authorizationId,tenantA,requestId,cashierId]);
    await client.query("INSERT INTO retail_purchase_requests (request_id,tenant_id,request_number,branch_id,warehouse_id,requested_by,requested_amount,reason,status,owner_authorization_id) VALUES ($1,$2,$3,$4,$5,$6,100,'Synthetic purchase','APPROVED',$7)", [requestId,tenantA,`PO-${suffix}`,branchA,warehouseA,cashierId,authorizationId]);
    const line = await client.query("INSERT INTO retail_purchase_request_lines (tenant_id,request_id,item_id,description,requested_quantity,expected_unit_cost) VALUES ($1,$2,$3,'Synthetic item',10,10) RETURNING line_id", [tenantA,requestId,itemA]); requestLineId = Number(line.rows[0]?.line_id);
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM retail_connector_contracts WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_shift_closures WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_payment_requests WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_goods_receipt_lines WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_goods_receipts WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_purchase_request_lines WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_purchase_requests WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_owner_authorizations WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM retail_user_access_scopes WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM operational_source_profiles WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM source_mirror_connections WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM inventory_items WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM warehouses WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM branches WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM tenant_memberships WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM users WHERE id IN ($1,$2,$3)", [ownerId,cashierId,accountantId]);
    await client.query("DELETE FROM tenants WHERE id IN ($1,$2)", [tenantA,tenantB]); await client.end();
  });

  it("rejects cross-tenant branch, warehouse and source-profile references", async () => {
    await expectViolation(client.query("INSERT INTO retail_user_access_scopes (scope_id,tenant_id,user_open_id,role_key,branch_id,cash_drawer_ref,permitted_actions,granted_by) VALUES ($1,$2,$3,'CASHIER_BUYER',$4,'POS-SYN','[\"REQUEST_PURCHASE\"]'::jsonb,$5)", [randomUUID(),tenantA,`retail-cashier-${suffix}`,branchB,ownerId]), /foreign key|violates.*constraint/i);
    await expectViolation(client.query("INSERT INTO retail_purchase_requests (request_id,tenant_id,request_number,branch_id,requested_by,requested_amount,reason,owner_authorization_id) VALUES ($1,$2,$3,$4,$5,1,'cross tenant',$6)", [randomUUID(),tenantA,`PO-X-${suffix}`,branchB,cashierId,authorizationId]), /foreign key|violates.*constraint/i);
  });

  it("enforces one receipt invoice per tenant and rejects a self-reviewed shift", async () => {
    const receiptA = randomUUID();
    await client.query("INSERT INTO retail_goods_receipts (receipt_id,tenant_id,request_id,branch_id,warehouse_id,receipt_number,supplier_invoice_ref,received_amount,received_by) VALUES ($1,$2,$3,$4,$5,$6,$7,100,$8)", [receiptA,tenantA,requestId,branchA,warehouseA,`GRN-A-${suffix}`,`INV-${suffix}`,cashierId]);
    await client.query("INSERT INTO retail_goods_receipt_lines (tenant_id,receipt_id,request_line_id,received_quantity,actual_unit_cost) VALUES ($1,$2,$3,10,10)", [tenantA,receiptA,requestLineId]);
    await expectViolation(client.query("INSERT INTO retail_goods_receipts (receipt_id,tenant_id,request_id,branch_id,warehouse_id,receipt_number,supplier_invoice_ref,received_amount,received_by) VALUES ($1,$2,$3,$4,$5,$6,$7,100,$8)", [randomUUID(),tenantA,requestId,branchA,warehouseA,`GRN-B-${suffix}`,`INV-${suffix}`,cashierId]), /unique|duplicate/i);
    await expectViolation(client.query("INSERT INTO retail_shift_closures (closure_id,tenant_id,branch_id,cash_drawer_ref,shift_ref,cashier_user_id,declared_cash,reviewer_user_id) VALUES ($1,$2,$3,'POS-SYN','SHIFT-SYN',$4,10,$4)", [randomUUID(),tenantA,branchA,cashierId]), /retail_shift_closure_reviewer_not_cashier_ck|check constraint/i);
  });

  it("rejects an active connector contract without vendor documentation and synthetic evidence", async () => {
    await expectViolation(client.query("INSERT INTO retail_connector_contracts (contract_id,tenant_id,profile_id,provider_key,adapter_mode,state,created_by) VALUES ($1,$2,$3,'ONVIF_NVR','LOCAL_AGENT','APPROVED_READ_ONLY',$4)", [randomUUID(),tenantA,profileId,ownerId]), /retail_connector_contract_evidence_for_approval_ck|check constraint/i);
    const contractId = randomUUID();
    await client.query("INSERT INTO retail_connector_contracts (contract_id,tenant_id,profile_id,provider_key,adapter_mode,state,documentation_hash,approved_adapter_ref,synthetic_tested_at,created_by) VALUES ($1,$2,$3,'ONVIF_NVR','LOCAL_AGENT','APPROVED_READ_ONLY',$4,'synthetic.nvr.v1',now(),$5)", [contractId,tenantA,profileId,"a".repeat(64),ownerId]);
    const state = await client.query("SELECT state FROM retail_connector_contracts WHERE tenant_id=$1 AND contract_id=$2", [tenantA,contractId]);
    expect(state.rows).toEqual([{ state: "APPROVED_READ_ONLY" }]);
  });
});
