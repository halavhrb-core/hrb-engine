import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../server/db";
import { setPassword } from "../server/_core/passwordCredential";

const databaseUrl = process.env.DATABASE_URL ?? "";
if (!databaseUrl.startsWith("postgres")) throw new Error("DATABASE_URL_REQUIRED");
const databaseName = new URL(databaseUrl).pathname.toLowerCase();
if (!/test|verify|acceptance|e2e/.test(databaseName)) throw new Error("DISPOSABLE_E2E_DATABASE_REQUIRED");

const password = process.env.HRB_E2E_SEED_PASSWORD ?? "";
if (password.length < 12) throw new Error("HRB_E2E_SEED_PASSWORD_TOO_SHORT");

const runId = (process.env.HRB_E2E_RUN_ID ?? "local").replace(/[^a-z0-9-]/gi, "").slice(0, 24) || "local";
const db = await getDb();
if (!db) throw new Error("DATABASE_UNAVAILABLE");

const accounts = {
  owner: {
    tenantId: `e2e-owner-${runId}`,
    openId: `e2e-owner-${runId}`,
    email: `owner-${runId}@example.invalid`,
    role: "admin",
    tenantRole: "business_owner",
  },
  tenantA: {
    tenantId: `e2e-a-${runId}`,
    openId: `e2e-a-${runId}`,
    email: `tenant-a-${runId}@example.invalid`,
    role: "user",
    tenantRole: "cashier_buyer",
  },
  tenantB: {
    tenantId: `e2e-b-${runId}`,
    openId: `e2e-b-${runId}`,
    email: `tenant-b-${runId}@example.invalid`,
    role: "admin",
    tenantRole: "business_owner",
  },
} as const;

const ids = new Map<string, number>();
for (const account of Object.values(accounts)) {
  await db.execute(sql`
    INSERT INTO tenants(id,name,plan,is_active,settings)
    VALUES (
      ${account.tenantId},
      ${`Playwright ${account.tenantId}`},
      'starter',
      true,
      ${JSON.stringify({enterprise:{enabledModules:account.tenantId===accounts.tenantB.tenantId?["inventory","retail","integrations","settings","accounting","crm","monitoring","logistics"]:["inventory","retail","integrations","settings"]}})}::jsonb
    )
  `);
  await db.execute(sql`
    INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence)
    VALUES (${account.tenantId},${`Playwright ${account.tenantId}`},'VERIFIED',now(),'playwright-seed','{}'::jsonb)
  `);
  await db.execute(sql`
    INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew)
    VALUES (${account.tenantId},'STARTER','ACTIVE',now(),false)
  `);
  await db.execute(sql`
    INSERT INTO legal_data_admissions
      (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,
       incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence)
    VALUES (
      ${account.tenantId},'APPROVED','PLAYWRIGHT','PLAYWRIGHT','PLAYWRIGHT','PLAYWRIGHT',
      'PLAYWRIGHT',true,false,'playwright-seed',now(),'{}'::jsonb
    )
  `);
  const user = await db.execute(sql`
    INSERT INTO users(openid,name,email,loginmethod,role,tenant_id,status)
    VALUES (
      ${account.openId},
      ${`Playwright ${account.openId}`},
      ${account.email},
      'playwright',
      ${account.role},
      ${account.tenantId},
      'active'
    )
    RETURNING id
  `);
  const userId = Number(user.rows[0]?.id);
  if (!Number.isSafeInteger(userId)) throw new Error("USER_SEED_FAILED");
  ids.set(account.openId, userId);
  await setPassword(userId, password);
  await db.execute(sql`
    INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
    VALUES (${account.openId},${account.tenantId},${account.tenantRole},'active')
  `);
}

await db.execute(sql`
  INSERT INTO role_permissions(tenant_id,role_name,permissions,description)
  VALUES (
    ${accounts.tenantA.tenantId},
    'cashier_buyer',
    '["dashboard","inventory","retail","integrations","settings"]'::jsonb,
    'Disposable Playwright cashier permissions'
  )
  ON CONFLICT (tenant_id,role_name) DO UPDATE
  SET permissions=EXCLUDED.permissions,description=EXCLUDED.description,updated_at=now()
`);

const branch = await db.execute(sql`
  INSERT INTO branches(tenant_id,code,name,is_active)
  VALUES (${accounts.tenantA.tenantId},${`E2E-${runId}`},'Playwright Branch',true)
  RETURNING id
`);
const branchId = Number(branch.rows[0]?.id);
const warehouse = await db.execute(sql`
  INSERT INTO warehouses(tenant_id,name,code,branch_id,is_active)
  VALUES (${accounts.tenantA.tenantId},'Playwright Warehouse',${`E2EW-${runId}`},${branchId},true)
  RETURNING id
`);
const warehouseId = Number(warehouse.rows[0]?.id);
const item = await db.execute(sql`
  INSERT INTO inventory_items(tenant_id,warehouse_id,branch_id,sku,name,quantity,unit_cost,is_active)
  VALUES (${accounts.tenantA.tenantId},${warehouseId},${branchId},${`E2E-BASE-${runId}`},'Playwright Receipt Item',0,10,true)
  RETURNING id
`);
const itemId = Number(item.rows[0]?.id);
const tenantAUserId = ids.get(accounts.tenantA.openId)!;

await db.execute(sql`
  INSERT INTO retail_user_access_scopes
    (scope_id,tenant_id,user_open_id,role_key,branch_id,warehouse_id,cash_drawer_ref,
     permitted_actions,request_limit,expires_at,granted_by)
  VALUES (
    ${randomUUID()},${accounts.tenantA.tenantId},${accounts.tenantA.openId},'CASHIER_BUYER',
    ${branchId},${warehouseId},'POS-E2E',
    '["BRANCH_OPERATIONS_READ","REQUEST_PURCHASE","RECEIVE_PURCHASE","DECLARE_SHIFT_CLOSE"]'::jsonb,
    1000,now()+interval '1 day',${tenantAUserId}
  )
`);

for (const browserName of ["chromium", "firefox", "webkit"] as const) {
  const requestId = randomUUID();
  const authorizationId = randomUUID();
  await db.execute(sql`
    INSERT INTO retail_owner_authorizations
      (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,state,
       requested_amount,amount_limit,reason,expires_at)
    VALUES (
      ${authorizationId},${accounts.tenantA.tenantId},'PURCHASE_REQUEST',${requestId},${tenantAUserId},
      'APPROVED',100,100,${`Playwright approved purchase ${browserName}`},now()+interval '1 day'
    )
  `);
  await db.execute(sql`
    INSERT INTO retail_purchase_requests
      (request_id,tenant_id,request_number,branch_id,warehouse_id,requested_by,requested_amount,
       reason,status,owner_authorization_id)
    VALUES (
      ${requestId},${accounts.tenantA.tenantId},${`PO-E2E-${runId}-${browserName}`},${branchId},${warehouseId},
      ${tenantAUserId},100,${`Playwright approved purchase ${browserName}`},'APPROVED',${authorizationId}
    )
  `);
  await db.execute(sql`
    INSERT INTO retail_purchase_request_lines
      (tenant_id,request_id,item_id,description,requested_quantity,expected_unit_cost)
    VALUES (
      ${accounts.tenantA.tenantId},${requestId},${itemId},${`Playwright Receipt Item ${browserName}`},10,10
    )
  `);
}

console.log(`OWNER_ID=${ids.get(accounts.owner.openId)}`);
console.log(`OWNER_EMAIL=${accounts.owner.email}`);
console.log(`TENANT_A_EMAIL=${accounts.tenantA.email}`);
console.log(`TENANT_B_EMAIL=${accounts.tenantB.email}`);
