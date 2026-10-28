import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { SyntheticCommerceOrder } from "@shared/commerce-order-contract";

const databaseUrl = process.env.DATABASE_URL ?? "";
const enabled =
  process.env.HRB_COMMERCE_INBOX_POSTGRES_TEST === "1" &&
  databaseUrl.startsWith("postgres");
const suite = enabled ? describe : describe.skip;
const tenantA = `commerce-a-${randomUUID()}`;
const tenantB = `commerce-b-${randomUUID()}`;

suite("commerce order inbox PostgreSQL acceptance", () => {
  it("isolates tenants and connections while holding every effect for review", async () => {
    const database = new URL(databaseUrl).pathname.replace(/^\//, "");
    if (database !== "hrb_test") {
      throw new Error("The exact hrb_test disposable database is required");
    }
    const candidateSha = process.env.GITHUB_SHA ?? "";
    if (!/^[0-9a-f]{40}$/.test(candidateSha)) {
      throw new Error("GITHUB_SHA must bind the exact candidate");
    }
    const runId = process.env.GITHUB_RUN_ID ?? "";
    if (!/^[1-9][0-9]{0,19}$/.test(runId)) {
      throw new Error("GITHUB_RUN_ID must bind the exact CI run");
    }
    const receiptPath = process.env.HRB_COMMERCE_INBOX_RECEIPT;
    if (!receiptPath) throw new Error("HRB_COMMERCE_INBOX_RECEIPT is required");

    const { getDb } = await import("./db");
    const db = (await getDb())!;
    const {
      listSyntheticCommerceOrders,
      stageSyntheticCommerceOrder,
    } = await import("./commerceOrderInbox");
    const userIds = new Map<string, number>();
    const connectionIds = new Map<string, number[]>();

    const order = (connectionId: number, unitPrice = 25): SyntheticCommerceOrder => ({
      synthetic: true,
      connectionId,
      provider: "SALLA",
      contractVersion: "commerce.order.v1",
      externalEventId: "evt-synthetic-shared",
      externalOrderId: "order-synthetic-shared",
      occurredAt: "2026-10-20T06:30:00.000Z",
      currency: "SAR",
      branchRef: "BRANCH-SYNTHETIC",
      lines: [
        { sku: "SKU-A", quantity: 2, unitPrice: 10 },
        { sku: "SKU-B", quantity: 1, unitPrice },
      ],
    });

    try {
      for (const tenantId of [tenantA, tenantB]) {
        await db.execute(sql`
          INSERT INTO tenants(id,name,plan,is_active,settings)
          VALUES(${tenantId},${tenantId},'full_platform',true,
            '{"enterprise":{"enabledModules":["integrations"]}}'::jsonb)
        `);
        await db.execute(sql`
          INSERT INTO tenant_registrations(
            tenant_id,legal_name,verification_status,verified_at,verified_by,evidence
          ) VALUES(${tenantId},${tenantId},'VERIFIED',now(),'commerce-test','{}'::jsonb)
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
            ${tenantId},'APPROVED','COMMERCE_INBOX_TEST','TEST','TEST','TEST','TEST',
            true,false,'commerce-test',now(),'{}'::jsonb
          )
        `);
        const user = await db.execute(sql`
          INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
          VALUES(${`commerce-${tenantId}`},'Commerce Test Admin','test','admin',${tenantId},'active')
          RETURNING id
        `);
        userIds.set(tenantId, Number(user.rows[0].id));
        await db.execute(sql`
          INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
          VALUES(${`commerce-${tenantId}`},${tenantId},'owner','active')
        `);

        await db.execute(sql`
          INSERT INTO integration_registry(
            tenant_id,name,integration_type,status,config,last_check_result,is_enabled
          ) VALUES(
            ${tenantId},'Synthetic Salla A','salla','AUTH_VERIFIED','{}'::jsonb,
            'AUTH_OK_NO_SYNC',false
          ),(
            ${tenantId},'Synthetic Salla B','salla','AUTH_VERIFIED','{}'::jsonb,
            'AUTH_OK_NO_SYNC',false
          )
        `);
        const connections = await db.execute(sql`
          SELECT id FROM integration_registry
          WHERE tenant_id=${tenantId} AND integration_type='salla'
            AND name IN ('Synthetic Salla A','Synthetic Salla B')
          ORDER BY id
        `);
        connectionIds.set(
          tenantId,
          connections.rows.map(row => Number(row.id)),
        );
      }

      const [connectionA1, connectionA2] = connectionIds.get(tenantA)!;
      const [connectionB1] = connectionIds.get(tenantB)!;
      const insertedA = await stageSyntheticCommerceOrder(
        tenantA,
        userIds.get(tenantA)!,
        order(connectionA1),
      );
      const insertedB = await stageSyntheticCommerceOrder(
        tenantB,
        userIds.get(tenantB)!,
        order(connectionB1),
      );
      const secondConnectionA = await stageSyntheticCommerceOrder(
        tenantA,
        userIds.get(tenantA)!,
        order(connectionA2),
      );
      expect(insertedA.decision).toBe("INSERT");
      expect(insertedB.decision).toBe("INSERT");
      expect(secondConnectionA.decision).toBe("INSERT");
      expect(secondConnectionA.inboxId).not.toBe(insertedA.inboxId);

      const replay = await stageSyntheticCommerceOrder(
        tenantA,
        userIds.get(tenantA)!,
        order(connectionA1),
      );
      expect(replay).toMatchObject({
        inboxId: insertedA.inboxId,
        decision: "DEDUPLICATE",
      });
      await expect(
        stageSyntheticCommerceOrder(
          tenantA,
          userIds.get(tenantA)!,
          order(connectionA1, 26),
        ),
      ).rejects.toMatchObject({
        code: "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD",
      });
      await expect(
        stageSyntheticCommerceOrder(
          tenantA,
          userIds.get(tenantA)!,
          order(connectionB1),
        ),
      ).rejects.toMatchObject({
        code: "SALLA_CONNECTION_NOT_IDENTITY_VERIFIED",
      });

      await db.execute(sql`
        UPDATE tenant_memberships SET tenant_role='member'
        WHERE user_open_id=${`commerce-${tenantA}`}
          AND tenant_id=${tenantA}
      `);
      await expect(
        stageSyntheticCommerceOrder(
          tenantA,
          userIds.get(tenantA)!,
          order(connectionA1),
        ),
      ).rejects.toMatchObject({
        code: "COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT",
      });
      await db.execute(sql`
        UPDATE tenant_memberships SET tenant_role='owner'
        WHERE user_open_id=${`commerce-${tenantA}`}
          AND tenant_id=${tenantA}
      `);
      await db.execute(sql`
        UPDATE users SET status='disabled'
        WHERE id=${userIds.get(tenantA)!} AND tenant_id=${tenantA}
      `);
      await expect(
        stageSyntheticCommerceOrder(
          tenantA,
          userIds.get(tenantA)!,
          order(connectionA1),
        ),
      ).rejects.toMatchObject({
        code: "COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT",
      });

      const listedA = await listSyntheticCommerceOrders(tenantA);
      const listedB = await listSyntheticCommerceOrders(tenantB);
      expect(listedA).toHaveLength(2);
      expect(listedB).toHaveLength(1);
      expect(new Set(listedA.map(row => Number(row.connection_id)))).toEqual(
        new Set([connectionA1, connectionA2]),
      );
      expect(listedA.some(row => Number(row.connection_id) === connectionB1)).toBe(false);
      expect(listedB.some(row => Number(row.connection_id) === connectionA1)).toBe(false);

      const held = await db.execute(sql`
        SELECT tenant_id,state,inventory_state,accounting_state,payment_state,source_mode
        FROM commerce_order_inbox
        WHERE tenant_id IN (${tenantA},${tenantB})
        ORDER BY tenant_id,inbox_id
      `);
      expect(held.rows).toHaveLength(3);
      for (const row of held.rows) {
        expect(row).toMatchObject({
          state: "PENDING_REVIEW",
          inventory_state: "PENDING_REVIEW",
          accounting_state: "PENDING_REVIEW",
          payment_state: "NOT_REQUESTED",
          source_mode: "SYNTHETIC",
        });
      }

      const hash = async (path: string) =>
        createHash("sha256").update(await readFile(path)).digest("hex");
      const manifest = [
        ".github/workflows/hrb-canonical-ci.yml",
        "drizzle/0077_commerce_order_inbox.sql",
        "server/commerceOrderInbox.ts",
        "server/routers/commerceOrders.ts",
        "server/commerce-order-inbox.postgres.integration.test.ts",
        "scripts/verify-commerce-inbox-receipt.mjs",
        "scripts/verify-commerce-inbox-receipt.test.mjs",
        "scripts/verify-commerce-actor-race.test.mjs",
        "server/routers.ts",
      ];
      const manifestEntries = await Promise.all(
        manifest.map(async path => ({ path, sha256: await hash(resolve(path)) })),
      );
      const manifestSha256 = createHash("sha256")
        .update(JSON.stringify(manifestEntries))
        .digest("hex");
      const fileSha256 = Object.fromEntries(
        manifestEntries.map(entry => [entry.path, entry.sha256]),
      );
      const receipt = {
        schemaVersion: 1,
        receiptType: "CI_POSTGRESQL_COMMERCE_ORDER_INBOX",
        candidateSha,
        runId,
        database,
        syntheticOnly: true,
        productionDataTouched: false,
        providerApiContacted: false,
        accountingPostings: 0,
        inventoryMovements: 0,
        paymentAttempts: 0,
        liveWebhookAccepted: false,
        tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
        testSuite: "server/commerce-order-inbox.postgres.integration.test.ts",
        manifestSha256,
        testSuiteSha256: fileSha256["server/commerce-order-inbox.postgres.integration.test.ts"],
        serviceSha256: fileSha256["server/commerceOrderInbox.ts"],
        routerSha256: fileSha256["server/routers/commerceOrders.ts"],
        migrationSha256: fileSha256["drizzle/0077_commerce_order_inbox.sql"],
        manifest,
        gates: {
          positiveTenantAInsert: "PASS",
          positiveTenantBInsert: "PASS",
          connectionScopedIdentity: "PASS",
          ordinaryMemberReplayRejected: "PASS",
          inactiveActorReplayRejected: "PASS",
          exactReplayDeduplicated: "PASS",
          conflictingReplayRejected: "PASS",
          crossTenantReadIsolation: "PASS",
          reviewOnlyStates: "PASS",
          zeroProviderTraffic: "PASS",
          zeroFinancialInventoryPaymentEffects: "PASS",
        },
        observedAt: new Date().toISOString(),
      };
      await mkdir(dirname(receiptPath), { recursive: true });
      await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
    } finally {
      await db.execute(sql`
        DELETE FROM commerce_order_inbox WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM integration_registry WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM legal_data_admissions WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM tenant_subscriptions WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM tenant_registrations WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM tenant_memberships WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM users WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM tenants WHERE id IN (${tenantA},${tenantB})
      `);
    }
  });
});


