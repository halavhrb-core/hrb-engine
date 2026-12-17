import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { validateDisposableWhatsAppDatabaseUrl } from "./whatsappAcceptanceSafety";

const databaseUrl = process.env.DATABASE_URL ?? "";
const enabled = process.env.HRB_WHATSAPP_INBOX_POSTGRES_TEST === "1";
const suite = enabled ? describe : describe.skip;
const tenantA = `whatsapp-a-${randomUUID()}`;
const tenantB = `whatsapp-b-${randomUUID()}`;
const accountA = randomUUID();
const accountB = randomUUID();
const phoneA = "15550001001";
const phoneB = "15550001002";
const wabaA = "900001";
const wabaB = "900002";
const occurredAt = new Date("2026-10-19T01:30:00.000Z");

suite("WhatsApp tenant inbox PostgreSQL acceptance", () => {
  it("binds WABA+phone, isolates tenants and rejects conflicting replay", async () => {
    const database = validateDisposableWhatsAppDatabaseUrl(databaseUrl)
      .pathname.replace(/^\//, "");
    const candidateSha = process.env.GITHUB_SHA ?? "";
    if (!/^[0-9a-f]{40}$/.test(candidateSha)) {
      throw new Error("GITHUB_SHA must bind the exact candidate");
    }
    const receiptPath = process.env.HRB_WHATSAPP_INBOX_RECEIPT;
    if (!receiptPath) throw new Error("HRB_WHATSAPP_INBOX_RECEIPT is required");
    if (!process.env.HRB_SECRET_ENCRYPTION_KEY) {
      throw new Error("A synthetic encryption key is required");
    }

    const { getDb } = await import("../db");
    const db = (await getDb())!;
    const {
      listWhatsAppInbox,
      persistWhatsAppWebhookEvents,
    } = await import("./whatsappStore");

    const event = (
      phoneNumberId: string,
      wabaId: string,
      content: string,
      payloadSha256: string,
    ) => ({
      eventId: "wamid.synthetic.shared",
      phoneNumberId,
      wabaId,
      kind: "MESSAGE" as const,
      messageId: "wamid.synthetic.shared",
      senderWaId: phoneNumberId === phoneA ? "15550002001" : "15550002002",
      recipientWaId: phoneNumberId,
      messageType: "text",
      occurredAt,
      content,
      payloadSha256,
    });

    try {
      for (const tenantId of [tenantA, tenantB]) {
        await db.execute(sql`
          INSERT INTO tenants(id,name,plan,is_active,settings)
          VALUES(${tenantId},${tenantId},'full_platform',true,'{}'::jsonb)
        `);
      }
      await db.execute(sql`
        INSERT INTO whatsapp_business_accounts(
          account_id,tenant_id,waba_id,phone_number_id,status
        ) VALUES
          (${accountA}::uuid,${tenantA},${wabaA},${phoneA},'ACTIVE'),
          (${accountB}::uuid,${tenantB},${wabaB},${phoneB},'ACTIVE')
      `);

      expect(
        await persistWhatsAppWebhookEvents([
          event(phoneA, wabaA, "رسالة اصطناعية أ", "a".repeat(64)),
        ]),
      ).toEqual({ inserted: 1, deduplicated: 0, unmappedPhoneNumberIds: [] });
      expect(
        await persistWhatsAppWebhookEvents([
          event(phoneB, wabaB, "رسالة اصطناعية ب", "b".repeat(64)),
        ]),
      ).toEqual({ inserted: 1, deduplicated: 0, unmappedPhoneNumberIds: [] });

      const inboxA = await listWhatsAppInbox(tenantA);
      const inboxB = await listWhatsAppInbox(tenantB);
      expect(inboxA).toHaveLength(1);
      expect(inboxB).toHaveLength(1);
      expect(inboxA[0].content).toBe("رسالة اصطناعية أ");
      expect(inboxB[0].content).toBe("رسالة اصطناعية ب");
      expect(inboxA.some(item => item.content === "رسالة اصطناعية ب")).toBe(false);
      expect(inboxB.some(item => item.content === "رسالة اصطناعية أ")).toBe(false);

      expect(
        await persistWhatsAppWebhookEvents([
          event(phoneA, wabaA, "رسالة اصطناعية أ", "a".repeat(64)),
        ]),
      ).toEqual({ inserted: 0, deduplicated: 1, unmappedPhoneNumberIds: [] });

      await expect(
        persistWhatsAppWebhookEvents([
          event(phoneA, wabaA, "رسالة اصطناعية أ", "c".repeat(64)),
        ]),
      ).rejects.toThrow("WHATSAPP_EVENT_CONFLICT");

      await expect(
        persistWhatsAppWebhookEvents([
          event(phoneA, wabaA, "محتوى متعارض", "d".repeat(64)),
        ]),
      ).rejects.toThrow("WHATSAPP_EVENT_CONFLICT");

      const wrongWaba = await persistWhatsAppWebhookEvents([
        {
          ...event(phoneA, wabaB, "ربط خاطئ", "e".repeat(64)),
          eventId: "wamid.synthetic.wrong-waba",
          messageId: "wamid.synthetic.wrong-waba",
        },
      ]);
      expect(wrongWaba).toEqual({
        inserted: 0,
        deduplicated: 0,
        unmappedPhoneNumberIds: [phoneA],
      });

      await expect(
        db.execute(sql`
          INSERT INTO whatsapp_webhook_events(
            tenant_id,event_id,phone_number_id,waba_id,event_kind,message_id,
            occurred_at,payload_sha256
          ) VALUES(
            ${tenantA},'wamid.synthetic.db-wrong-waba',${phoneA},${wabaB},
            'MESSAGE','wamid.synthetic.db-wrong-waba',${occurredAt},${"f".repeat(64)}
          )
        `),
      ).rejects.toThrow();

      await expect(
        db.execute(sql`
          INSERT INTO whatsapp_webhook_events(
            tenant_id,event_id,phone_number_id,waba_id,event_kind,message_id,
            occurred_at,payload_sha256
          ) VALUES(
            ${tenantA},'wamid.synthetic.bad-digest',${phoneA},${wabaA},
            'MESSAGE','wamid.synthetic.bad-digest',${occurredAt},'not-a-sha256'
          )
        `),
      ).rejects.toThrow();

      const encrypted = await db.execute(sql`
        SELECT content_encrypted
        FROM whatsapp_webhook_events
        WHERE tenant_id=${tenantA} AND event_id='wamid.synthetic.shared'
      `);
      expect(String(encrypted.rows[0].content_encrypted)).toMatch(/^v1:/);
      expect(String(encrypted.rows[0].content_encrypted)).not.toContain(
        "رسالة اصطناعية أ",
      );

      const manifest = [
        "drizzle/0078_whatsapp_account_identity.sql",
        "scripts/assert-latest-canonical-schema.sh",
        "server/integrations/whatsappAcceptanceSafety.ts",
        "server/integrations/whatsappAcceptanceSafety.test.ts",
        "server/integrations/whatsappStore.ts",
        "server/integrations/whatsappStore.postgres.integration.test.ts",
        "scripts/verify-whatsapp-account-identity.test.mjs",
        "scripts/verify-whatsapp-inbox-receipt.mjs",
        "scripts/verify-whatsapp-inbox-receipt.test.mjs",
      ];
      const suitePath = fileURLToPath(import.meta.url);
      const storePath = resolve("server/integrations/whatsappStore.ts");
      const migrationPath = resolve("drizzle/0078_whatsapp_account_identity.sql");
      const schemaGatePath = resolve("scripts/assert-latest-canonical-schema.sh");
      const manifestEntries = await Promise.all(
        manifest.map(async path => ({
          path,
          sha256: createHash("sha256")
            .update(await readFile(resolve(path)))
            .digest("hex"),
        })),
      );
      const receipt = {
        schemaVersion: 1,
        receiptType: "CI_POSTGRESQL_WHATSAPP_INBOX",
        candidateSha,
        database,
        databaseEndpointScope: "NUMERIC_LOOPBACK_ONLY",
        syntheticOnly: true,
        productionDataTouched: false,
        metaApiContacted: false,
        outboundMessages: 0,
        tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
        testSuite: "server/integrations/whatsappStore.postgres.integration.test.ts",
        testSuiteSha256: createHash("sha256")
          .update(await readFile(suitePath))
          .digest("hex"),
        storeSha256: createHash("sha256")
          .update(await readFile(storePath))
          .digest("hex"),
        migrationSha256: createHash("sha256")
          .update(await readFile(migrationPath))
          .digest("hex"),
        schemaGateSha256: createHash("sha256")
          .update(await readFile(schemaGatePath))
          .digest("hex"),
        manifest,
        manifestSha256: createHash("sha256")
          .update(JSON.stringify(manifestEntries))
          .digest("hex"),
        gates: {
          disposableDatabaseEndpointValidated: "PASS",
          activePhoneAndWabaAccepted: "PASS",
          wrongWabaRejected: "PASS",
          databaseAccountIdentityBound: "PASS",
          payloadDigestConstrained: "PASS",
          positiveTenantAInbox: "PASS",
          positiveTenantBInbox: "PASS",
          crossTenantReadIsolation: "PASS",
          exactReplayDeduplicated: "PASS",
          conflictingReplayRejected: "PASS",
          contentEncryptedAtRest: "PASS",
          decryptedInboxExact: "PASS",
        },
        observedAt: new Date().toISOString(),
      };
      await mkdir(dirname(receiptPath), { recursive: true });
      await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
    } finally {
      await db.execute(sql`
        DELETE FROM whatsapp_webhook_events
        WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM whatsapp_business_accounts
        WHERE tenant_id IN (${tenantA},${tenantB})
      `);
      await db.execute(sql`
        DELETE FROM tenants WHERE id IN (${tenantA},${tenantB})
      `);
    }
  });
});

