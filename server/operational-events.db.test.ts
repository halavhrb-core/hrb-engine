import { randomUUID, createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function expectViolation(operation: Promise<unknown>, matcher: RegExp) {
  try { await operation; throw new Error("EXPECTED_CONSTRAINT_VIOLATION"); }
  catch (error) { expect(String((error as { message?: unknown }).message ?? error)).toMatch(matcher); }
}

describeIfDb("operational events native PostgreSQL contract", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `ops-a-${suffix}`.slice(0, 63); const tenantB = `ops-b-${suffix}`.slice(0, 63);
  const connectionA = randomUUID(); const connectionB = randomUUID(); const profileA = randomUUID(); const profileB = randomUUID(); const eventA = randomUUID();
  let client: Client; let userA = 0; let userB = 0;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl }); await client.connect();
    await client.query("INSERT INTO tenants (id,name,plan,is_active) VALUES ($1,'Operational A','starter',true),($2,'Operational B','starter',true)", [tenantA, tenantB]);
    const users = await client.query(`INSERT INTO users (openid,name,loginmethod,role,tenant_id,status) VALUES ($1,'Operational A','test','admin',$2,'active'),($3,'Operational B','test','admin',$4,'active') RETURNING id,tenant_id`, [`ops-a-${suffix}`,tenantA,`ops-b-${suffix}`,tenantB]);
    userA = Number(users.rows.find((r) => r.tenant_id === tenantA)?.id); userB = Number(users.rows.find((r) => r.tenant_id === tenantB)?.id);
    await client.query(`INSERT INTO source_mirror_connections (connection_id,tenant_id,source_label,source_method,created_by) VALUES ($1,$2,'Synthetic camera A','LOCAL_AGENT',$3),($4,$5,'Synthetic POS B','LOCAL_AGENT',$6)`, [connectionA,tenantA,userA,connectionB,tenantB,userB]);
    await client.query(`INSERT INTO operational_source_profiles (profile_id,tenant_id,connection_id,source_kind,display_name,state,permitted_domains,retention_days,created_by) VALUES ($1,$2,$3,'CAMERA','Synthetic Camera A','ACTIVE','["INVENTORY"]'::jsonb,30,$4),($5,$6,$7,'POS','Synthetic POS B','ACTIVE','["ACCOUNTING"]'::jsonb,30,$8)`, [profileA,tenantA,connectionA,userA,profileB,tenantB,connectionB,userB]);
  });
  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM operational_event_audit_log WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM operational_event_correlations WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM operational_observed_events WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM operational_source_profiles WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM source_mirror_connections WHERE tenant_id IN ($1,$2)", [tenantA,tenantB]);
    await client.query("DELETE FROM users WHERE id IN ($1,$2)", [userA,userB]); await client.query("DELETE FROM tenants WHERE id IN ($1,$2)", [tenantA,tenantB]); await client.end();
  });

  it("enforces a tenant-owned source profile and one observation per external event", async () => {
    await client.query(`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,vehicle_token,evidence_hash,payload,created_by) VALUES ($1,$2,$3,'camera-${suffix}','VEHICLE_TOKEN_OBSERVED',now(),'branch-synthetic','vehicle-token-synthetic',$4,'{"vehicleClass":"VAN"}'::jsonb,$5)`, [eventA,tenantA,profileA,digest(`event-a-${suffix}`),userA]);
    await expectViolation(client.query(`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,evidence_hash,payload) VALUES ($1,$2,$3,'camera-${suffix}','VEHICLE_TOKEN_OBSERVED',now(),'branch-synthetic',$4,'{}'::jsonb)`, [randomUUID(),tenantA,profileA,digest(`duplicate-${suffix}`)]), /unique|duplicate/i);
    await expectViolation(client.query(`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,evidence_hash,payload) VALUES ($1,$2,$3,'cross-${suffix}','POS_RECEIPT',now(),'branch-synthetic',$4,'{}'::jsonb)`, [randomUUID(),tenantA,profileB,digest(`cross-${suffix}`)]), /foreign key|violates.*constraint/i);
  });

  it("rejects observation payloads that contain camera media or a plate number", async () => {
    await expectViolation(client.query(`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,evidence_hash,payload) VALUES ($1,$2,$3,'media-${suffix}','VEHICLE_CLASS_OBSERVED',now(),'branch-synthetic',$4,'{"image":"blocked"}'::jsonb)`, [randomUUID(),tenantA,profileA,digest(`media-${suffix}`)]), /operational_observed_events_payload_no_media_ck|check constraint/i);
    await expectViolation(client.query(`INSERT INTO operational_observed_events (event_id,tenant_id,profile_id,external_event_id,event_kind,occurred_at,branch_ref,evidence_hash,payload) VALUES ($1,$2,$3,'plate-${suffix}','VEHICLE_CLASS_OBSERVED',now(),'branch-synthetic',$4,'{"plateNumber":"blocked"}'::jsonb)`, [randomUUID(),tenantA,profileA,digest(`plate-${suffix}`)]), /operational_observed_events_payload_no_media_ck|check constraint/i);
  });

  it("confines a proposed invoice correlation to the observation tenant and defaults it to review", async () => {
    const correlation = randomUUID();
    await client.query(`INSERT INTO operational_event_correlations (correlation_id,tenant_id,event_id,document_type,document_ref,reason_code,occurred_delta_seconds) VALUES ($1,$2,$3,'INVOICE','synthetic-invoice','VEHICLE_TOKEN_TIME_WINDOW',120)`, [correlation,tenantA,eventA]);
    const row = await client.query("SELECT correlation_state FROM operational_event_correlations WHERE tenant_id=$1 AND correlation_id=$2", [tenantA,correlation]);
    expect(row.rows).toEqual([{ correlation_state: "REVIEW_REQUIRED" }]);
    await expectViolation(client.query(`INSERT INTO operational_event_correlations (correlation_id,tenant_id,event_id,document_type,document_ref,reason_code,occurred_delta_seconds) VALUES ($1,$2,$3,'INVOICE','cross-tenant','SAME_BRANCH_TIME_WINDOW',5)`, [randomUUID(),tenantB,eventA]), /foreign key|violates.*constraint/i);
  });
});
