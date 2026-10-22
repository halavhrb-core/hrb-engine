import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL ?? "";
const enabled =
  process.env.HRB_SOCIAL_LIFECYCLE_POSTGRES_TEST === "1" &&
  databaseUrl.startsWith("postgres");
const suite = enabled ? describe : describe.skip;
const tenantA = `social-a-${randomUUID()}`;
const tenantB = `social-b-${randomUUID()}`;
const userIds = new Map<string, number>();

let db: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
let callerA: ReturnType<
  typeof import("./routers/integrations").integrationsRouter.createCaller
>;
let callerB: typeof callerA;

const context = (tenantId: string) =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: `social-${tenantId}`,
    },
  }) as never;

suite("social adapter PostgreSQL lifecycle acceptance", () => {
  beforeAll(async () => {
    const database = new URL(databaseUrl).pathname.replace(/^\//, "");
    if (database !== "hrb_test") {
      throw new Error("The exact hrb_test disposable database is required");
    }
    const candidateSha = process.env.GITHUB_SHA ?? "";
    if (!/^[0-9a-f]{40}$/.test(candidateSha)) {
      throw new Error("GITHUB_SHA must bind the exact candidate");
    }
    if (!process.env.HRB_SOCIAL_LIFECYCLE_RECEIPT) {
      throw new Error("HRB_SOCIAL_LIFECYCLE_RECEIPT is required");
    }
    const { getDb } = await import("./db");
    db = (await getDb())!;

    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES(${tenantId},${tenantId},'full_platform',true,
          '{"enterprise":{"enabledModules":["integrations"]}}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations(
          tenant_id,legal_name,verification_status,verified_at,verified_by,evidence
        ) VALUES(${tenantId},${tenantId},'VERIFIED',now(),'social-test','{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew)
        VALUES(${tenantId},'FULL_PLATFORM','ACTIVE',now(),false)
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions(
          tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,
          retention_policy_version,incident_response_version,data_residency_reviewed,
          cross_border_processing,approved_by,approved_at,evidence
        ) VALUES(
          ${tenantId},'APPROVED','SOCIAL_LIFECYCLE_TEST','TEST','TEST','TEST','TEST',
          true,false,'social-test',now(),'{}'::jsonb
        )
      `);
      const user = await db.execute(sql`
        INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
        VALUES(${`social-${tenantId}`},'Social Test Admin','test','admin',${tenantId},'active')
        RETURNING id
      `);
      userIds.set(tenantId, Number(user.rows[0].id));
    }

    const { integrationsRouter } = await import("./routers/integrations");
    callerA = integrationsRouter.createCaller(context(tenantA));
    callerB = integrationsRouter.createCaller(context(tenantB));
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`DELETE FROM audit_trail WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM integration_registry WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  });

  it("isolates disconnect, clears local authority and durably rearms reconnect", async () => {
    expect(await callerA.beginConnection({ integrationId: "telegram" })).toMatchObject({
      started: true,
      state: "AWAITING_AUTHORIZATION",
    });
    expect(await callerB.beginConnection({ integrationId: "telegram" })).toMatchObject({
      started: true,
      state: "AWAITING_AUTHORIZATION",
    });

    for (const [tenantId, suffix] of [[tenantA, "a"], [tenantB, "b"]] as const) {
      await db.execute(sql`
        UPDATE integration_registry
        SET status='AUTH_VERIFIED', is_enabled=false, last_check_result='AUTH_OK_NO_SYNC',
            config=jsonb_build_object(
              'setup',jsonb_build_object('sourceAlias',${`synthetic-${suffix}`}),
              'encryptedCredential',${`synthetic-secret-${suffix}`},
              'credentialProvider','telegram',
              'providerIdentity',${`synthetic-identity-${suffix}`},
              'keep',${`safe-${suffix}`}
            )
        WHERE tenant_id=${tenantId} AND integration_type='telegram'
      `);
    }

    expect(await callerB.beginConnection({ integrationId: "telegram" })).toMatchObject({
      started: false,
      state: "AUTH_VERIFIED",
      startUrl: null,
      alreadyEstablished: true,
    });
    const verifiedB = await db.execute(sql`
      SELECT status,config FROM integration_registry
      WHERE tenant_id=${tenantB} AND integration_type='telegram'
    `);
    expect(verifiedB.rows).toHaveLength(1);
    expect(verifiedB.rows[0].status).toBe("AUTH_VERIFIED");
    expect(verifiedB.rows[0].config).toMatchObject({
      encryptedCredential: "synthetic-secret-b",
      providerIdentity: "synthetic-identity-b",
    });

    expect(await callerA.disconnectSocial({ integrationId: "telegram" })).toEqual({
      disconnected: true,
      state: "DISCONNECTED_LOCAL",
      providerRevocationVerified: false,
    });
    const disconnectedA = await db.execute(sql`
      SELECT status,is_enabled,last_check_result,config
      FROM integration_registry
      WHERE tenant_id=${tenantA} AND integration_type='telegram'
    `);
    expect(disconnectedA.rows).toHaveLength(1);
    expect(disconnectedA.rows[0]).toMatchObject({
      status: "DISABLED",
      is_enabled: false,
      last_check_result: "DISCONNECTED_LOCAL",
    });
    expect(disconnectedA.rows[0].config).toMatchObject({
      setup: { sourceAlias: "synthetic-a" },
      keep: "safe-a",
    });
    expect(disconnectedA.rows[0].config).not.toHaveProperty("encryptedCredential");
    expect(disconnectedA.rows[0].config).not.toHaveProperty("credentialProvider");
    expect(disconnectedA.rows[0].config).not.toHaveProperty("providerIdentity");

    await callerA.beginConnection({ integrationId: "telegram" });
    const rearmedA = await db.execute(sql`
      SELECT status,is_enabled,last_check_result,config
      FROM integration_registry
      WHERE tenant_id=${tenantA} AND integration_type='telegram'
    `);
    expect(rearmedA.rows).toHaveLength(1);
    expect(rearmedA.rows[0]).toMatchObject({
      status: "AWAITING_AUTHORIZATION",
      is_enabled: false,
      last_check_result: "AWAITING_AUTH",
    });
    expect(rearmedA.rows[0].config).toMatchObject({
      setup: { sourceAlias: "synthetic-a" },
      keep: "safe-a",
    });

    const finalB = await db.execute(sql`
      SELECT status,config FROM integration_registry
      WHERE tenant_id=${tenantB} AND integration_type='telegram'
    `);
    expect(finalB.rows).toEqual(verifiedB.rows);

    const disconnectAudit = await db.execute(sql`
      SELECT new_value FROM audit_trail
      WHERE tenant_id=${tenantA}
        AND action='SOCIAL_CONNECTION_DISCONNECTED_LOCAL'
      ORDER BY created_at DESC LIMIT 1
    `);
    expect(disconnectAudit.rows[0].new_value).toEqual({
      providerRevocationVerified: false,
      outboundMessages: 0,
    });

    const receiptPath = process.env.HRB_SOCIAL_LIFECYCLE_RECEIPT!;
    const suitePath = fileURLToPath(import.meta.url);
    const routerPath = resolve("server/routers/integrations.ts");
    const receipt = {
      schemaVersion: 1,
      receiptType: "CI_POSTGRESQL_SOCIAL_LIFECYCLE",
      candidateSha: process.env.GITHUB_SHA,
      database: "hrb_test",
      syntheticOnly: true,
      productionDataTouched: false,
      providerApiContacted: false,
      outboundMessagesOrPosts: 0,
      tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
      testSuite: "server/social-adapter-lifecycle.postgres.integration.test.ts",
      testSuiteSha256: createHash("sha256").update(await readFile(suitePath)).digest("hex"),
      routerSha256: createHash("sha256").update(await readFile(routerPath)).digest("hex"),
      manifest: [
        "server/routers/integrations.ts",
        "server/social-adapter-lifecycle.postgres.integration.test.ts",
        "scripts/verify-social-lifecycle-receipt.mjs",
        "scripts/verify-social-lifecycle-receipt.test.mjs",
      ],
      gates: {
        positiveTenantAHandoff: "PASS",
        positiveTenantBHandoff: "PASS",
        verifiedConnectionNotDowngraded: "PASS",
        verifiedConnectionHandoffSuppressed: "PASS",
        localDisconnectClearsCredential: "PASS",
        setupMetadataPreserved: "PASS",
        reconnectDurablyRearmed: "PASS",
        crossTenantIsolation: "PASS",
        providerRevocationNotClaimed: "PASS",
        zeroOutboundTraffic: "PASS",
      },
      observedAt: new Date().toISOString(),
    };
    await mkdir(dirname(receiptPath), { recursive: true });
    await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  });
});

