import { sql } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "../_core/secretCrypto";
import { getDb } from "../db";

export type WhatsAppWebhookEvent = {
  eventId: string;
  phoneNumberId: string;
  wabaId: string;
  kind: "MESSAGE" | "STATUS";
  messageId: string;
  conversationId?: string;
  senderWaId?: string;
  recipientWaId?: string;
  messageType?: string;
  deliveryStatus?: string;
  occurredAt: Date;
  content?: string;
  payloadSha256: string;
};

export type WhatsAppStoreResult = {
  inserted: number;
  deduplicated: number;
  unmappedPhoneNumberIds: string[];
};

export async function persistWhatsAppWebhookEvents(
  events: readonly WhatsAppWebhookEvent[],
): Promise<WhatsAppStoreResult> {
  const db = await getDb();
  if (!db) throw new Error("WHATSAPP_DATABASE_UNAVAILABLE");
  let inserted = 0;
  let deduplicated = 0;
  const unmapped = new Set<string>();
  await db.transaction(async tx => {
    for (const event of events) {
      const accounts = await tx.execute(sql`
        SELECT tenant_id
        FROM whatsapp_business_accounts
        WHERE phone_number_id = ${event.phoneNumberId}
          AND waba_id = ${event.wabaId}
          AND status = 'ACTIVE'
        LIMIT 1
        FOR SHARE
      `);
      const tenantId = String(
        (accounts.rows[0] as { tenant_id?: unknown } | undefined)?.tenant_id ?? "",
      );
      if (!tenantId) {
        unmapped.add(event.phoneNumberId);
        continue;
      }
      const contentEncrypted = event.content
        ? encryptSecret(event.content)
        : null;
      const saved = await tx.execute(sql`
        INSERT INTO whatsapp_webhook_events
          (tenant_id, event_id, phone_number_id, waba_id, event_kind,
           message_id, conversation_id, sender_wa_id, recipient_wa_id,
           message_type, delivery_status, occurred_at, content_encrypted,
           payload_sha256)
        VALUES
          (${tenantId}, ${event.eventId}, ${event.phoneNumberId},
           ${event.wabaId}, ${event.kind}, ${event.messageId},
           ${event.conversationId ?? null}, ${event.senderWaId ?? null},
           ${event.recipientWaId ?? null}, ${event.messageType ?? null},
           ${event.deliveryStatus ?? null}, ${event.occurredAt},
           ${contentEncrypted}, ${event.payloadSha256})
        ON CONFLICT (tenant_id, event_id) DO NOTHING
        RETURNING event_id
      `);
      if (saved.rows.length) {
        inserted++;
        continue;
      }

      const existing = await tx.execute(sql`
        SELECT phone_number_id, waba_id, event_kind, message_id,
               conversation_id, sender_wa_id, recipient_wa_id,
               message_type, delivery_status, occurred_at, content_encrypted,
               payload_sha256
        FROM whatsapp_webhook_events
        WHERE tenant_id = ${tenantId}
          AND event_id = ${event.eventId}
        LIMIT 1
        FOR SHARE
      `);
      const row = existing.rows[0];
      if (!row) throw new Error("WHATSAPP_EVENT_CONFLICT");
      const text = (value: unknown) => value == null ? undefined : String(value);
      const encrypted =
        typeof row.content_encrypted === "string" ? row.content_encrypted : undefined;
      const storedContent = encrypted ? decryptSecret(encrypted) : undefined;
      const sameEvent =
        String(row.phone_number_id) === event.phoneNumberId &&
        String(row.waba_id) === event.wabaId &&
        String(row.event_kind) === event.kind &&
        String(row.message_id) === event.messageId &&
        text(row.conversation_id) === event.conversationId &&
        text(row.sender_wa_id) === event.senderWaId &&
        text(row.recipient_wa_id) === event.recipientWaId &&
        text(row.message_type) === event.messageType &&
        text(row.delivery_status) === event.deliveryStatus &&
        new Date(String(row.occurred_at)).getTime() === event.occurredAt.getTime() &&
        storedContent === event.content &&
        String(row.payload_sha256) === event.payloadSha256;
      if (!sameEvent) throw new Error("WHATSAPP_EVENT_CONFLICT");
      deduplicated++;
    }
  });
  return {
    inserted,
    deduplicated,
    unmappedPhoneNumberIds: [...unmapped],
  };
}

export async function listWhatsAppInbox(
  tenantId: string,
  limit = 50,
): Promise<Array<{
  eventId: string;
  kind: string;
  messageId: string;
  conversationId: string | null;
  senderWaId: string | null;
  recipientWaId: string | null;
  messageType: string | null;
  deliveryStatus: string | null;
  occurredAt: string;
  content: string | null;
}>> {
  if (!tenantId.trim()) throw new Error("WHATSAPP_TENANT_REQUIRED");
  const db = await getDb();
  if (!db) throw new Error("WHATSAPP_DATABASE_UNAVAILABLE");
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const rows = await db.execute(sql`
    SELECT event_id, event_kind, message_id, conversation_id, sender_wa_id,
           recipient_wa_id, message_type, delivery_status, occurred_at,
           content_encrypted
    FROM whatsapp_webhook_events
    WHERE tenant_id = ${tenantId}
    ORDER BY occurred_at DESC, created_at DESC
    LIMIT ${safeLimit}
  `);
  return rows.rows.map(row => {
    const encrypted =
      typeof row.content_encrypted === "string" ? row.content_encrypted : null;
    return {
      eventId: String(row.event_id),
      kind: String(row.event_kind),
      messageId: String(row.message_id),
      conversationId:
        row.conversation_id == null ? null : String(row.conversation_id),
      senderWaId: row.sender_wa_id == null ? null : String(row.sender_wa_id),
      recipientWaId:
        row.recipient_wa_id == null ? null : String(row.recipient_wa_id),
      messageType: row.message_type == null ? null : String(row.message_type),
      deliveryStatus:
        row.delivery_status == null ? null : String(row.delivery_status),
      occurredAt: new Date(String(row.occurred_at)).toISOString(),
      content: encrypted ? decryptSecret(encrypted) : null,
    };
  });
}

