import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "../db";
import {
  listWhatsAppInbox,
  persistWhatsAppWebhookEvents,
  type WhatsAppWebhookEvent,
} from "./whatsappStore";

const url = process.env.DATABASE_URL || "";
const suite = url.startsWith("postgres") ? describe : describe.skip;
const tenantA = "wa-a-" + Date.now();
const tenantB = "wa-b-" + Date.now();
const phoneA = String(Date.now()) + "01";
const phoneB = String(Date.now()) + "02";
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;

const event = (
  phoneNumberId: string,
  eventId: string,
  content: string,
): WhatsAppWebhookEvent => ({
  eventId,
  phoneNumberId,
  wabaId: "900001",
  kind: "MESSAGE",
  messageId: eventId,
  senderWaId: "15550000001",
  recipientWaId: phoneNumberId,
  messageType: "text",
  occurredAt: new Date("2026-10-13T22:00:00.000Z"),
  content,
  payloadSha256: "a".repeat(64),
});

suite("WhatsApp durable inbox isolation", () => {
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname))
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
    vi.stubEnv(
      "HRB_SECRET_ENCRYPTION_KEY",
      randomBytes(32).toString("hex"),
    );
    db = (await getDb())!;
    for (const [tenant, phone] of [
      [tenantA, phoneA],
      [tenantB, phoneB],
    ]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES(${tenant},${tenant},'full_platform',true,'{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO whatsapp_business_accounts
          (account_id,tenant_id,waba_id,phone_number_id,status)
        VALUES(${randomUUID()}::uuid,${tenant},'900001',${phone},'ACTIVE')
      `);
    }
  });

  it("stores eight concurrent retries exactly once", async () => {
    const value = event(phoneA, "wamid.concurrent", "رسالة اختبار");
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        persistWhatsAppWebhookEvents([value]),
      ),
    );
    expect(results.reduce((n, item) => n + item.inserted, 0)).toBe(1);
    const rows = await db.execute(sql`
      SELECT count(*)::int AS n
      FROM whatsapp_webhook_events
      WHERE tenant_id=${tenantA} AND event_id=${value.eventId}
    `);
    expect(rows.rows[0].n).toBe(1);
  });

  it("keeps the same provider event ID isolated by tenant", async () => {
    await persistWhatsAppWebhookEvents([
      event(phoneA, "wamid.shared", "محتوى المؤسسة أ"),
      event(phoneB, "wamid.shared", "محتوى المؤسسة ب"),
    ]);
    const [a, b] = await Promise.all([
      listWhatsAppInbox(tenantA),
      listWhatsAppInbox(tenantB),
    ]);
    expect(a.some(item => item.content === "محتوى المؤسسة أ")).toBe(true);
    expect(a.some(item => item.content === "محتوى المؤسسة ب")).toBe(false);
    expect(b.some(item => item.content === "محتوى المؤسسة ب")).toBe(true);
    expect(b.some(item => item.content === "محتوى المؤسسة أ")).toBe(false);
    const raw = await db.execute(sql`
      SELECT content_encrypted
      FROM whatsapp_webhook_events
      WHERE tenant_id=${tenantA} AND event_id='wamid.shared'
    `);
    expect(String(raw.rows[0].content_encrypted)).not.toContain(
      "محتوى المؤسسة أ",
    );
  });

  it("refuses to assign an unmapped phone number to a tenant", async () => {
    const result = await persistWhatsAppWebhookEvents([
      event("19999999999", "wamid.unmapped", "لا يُخزن"),
    ]);
    expect(result).toEqual({
      inserted: 0,
      deduplicated: 0,
      unmappedPhoneNumberIds: ["19999999999"],
    });
  });
});
