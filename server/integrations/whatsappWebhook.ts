import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import express, { type Express, type Request, type Response } from "express";
import {
  persistWhatsAppWebhookEvents,
  type WhatsAppStoreResult,
  type WhatsAppWebhookEvent,
} from "./whatsappStore";

const PATH = "/api/integrations/whatsapp/webhook";
const ID = /^[A-Za-z0-9._:-]{1,256}$/;
const DIGITS = /^\d{5,32}$/;
const STATUS = new Set(["sent", "delivered", "read", "failed", "deleted"]);

type WhatsAppStore = (
  events: readonly WhatsAppWebhookEvent[],
) => Promise<WhatsAppStoreResult>;

export function verifyWhatsAppSignature(
  body: Buffer,
  header: string | undefined,
  secret: string,
): boolean {
  if (!secret || !header || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const actual = Buffer.from(header.slice(7), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function timestamp(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{1,12}$/.test(value)) return null;
  const result = new Date(Number(value) * 1000);
  return Number.isFinite(result.getTime()) ? result : null;
}

function contentOf(message: Record<string, any>): string | undefined {
  const candidates = [
    message.text?.body,
    message.image?.caption,
    message.video?.caption,
    message.document?.caption,
    message.button?.text,
    message.interactive?.button_reply?.title,
    message.interactive?.list_reply?.title,
  ];
  const value = candidates.find(item => typeof item === "string")?.trim();
  return value ? value.slice(0, 4096) : undefined;
}

export function parseWhatsAppWebhookEvents(
  payload: unknown,
  payloadSha256: string,
): WhatsAppWebhookEvent[] {
  const root = payload as { object?: unknown; entry?: unknown[] };
  if (root?.object !== "whatsapp_business_account" || !Array.isArray(root.entry))
    throw new Error("WHATSAPP_PAYLOAD_INVALID");
  const events: WhatsAppWebhookEvent[] = [];
  for (const entry of root.entry) {
    const item = entry as { id?: unknown; changes?: unknown[] };
    const wabaId = typeof item.id === "string" && DIGITS.test(item.id)
      ? item.id
      : "";
    if (!wabaId || !Array.isArray(item.changes)) continue;
    for (const change of item.changes) {
      const typed = change as { field?: unknown; value?: any };
      if (typed.field !== "messages") continue;
      const phoneNumberId = typed.value?.metadata?.phone_number_id;
      if (typeof phoneNumberId !== "string" || !DIGITS.test(phoneNumberId))
        continue;
      for (const raw of Array.isArray(typed.value?.messages)
        ? typed.value.messages
        : []) {
        const message = raw as Record<string, any>;
        const occurredAt = timestamp(message.timestamp);
        if (
          typeof message.id !== "string" ||
          !ID.test(message.id) ||
          typeof message.from !== "string" ||
          !DIGITS.test(message.from) ||
          !occurredAt
        ) continue;
        events.push({
          eventId: message.id,
          phoneNumberId,
          wabaId,
          kind: "MESSAGE",
          messageId: message.id,
          senderWaId: message.from,
          recipientWaId: phoneNumberId,
          messageType:
            typeof message.type === "string"
              ? message.type.slice(0, 32)
              : "unknown",
          occurredAt,
          content: contentOf(message),
          payloadSha256,
        });
      }
      for (const raw of Array.isArray(typed.value?.statuses)
        ? typed.value.statuses
        : []) {
        const state = raw as Record<string, any>;
        const occurredAt = timestamp(state.timestamp);
        if (
          typeof state.id !== "string" ||
          !ID.test(state.id) ||
          typeof state.status !== "string" ||
          !STATUS.has(state.status) ||
          !occurredAt
        ) continue;
        const eventId = `${state.id}:status:${state.status}:${state.timestamp}`;
        if (!ID.test(eventId)) continue;
        events.push({
          eventId,
          phoneNumberId,
          wabaId,
          kind: "STATUS",
          messageId: state.id,
          conversationId:
            typeof state.conversation?.id === "string" &&
            ID.test(state.conversation.id)
              ? state.conversation.id
              : undefined,
          recipientWaId:
            typeof state.recipient_id === "string" &&
            DIGITS.test(state.recipient_id)
              ? state.recipient_id
              : undefined,
          deliveryStatus: state.status,
          occurredAt,
          payloadSha256,
        });
      }
    }
  }
  return events;
}

export function registerWhatsAppWebhook(
  app: Express,
  store: WhatsAppStore = persistWhatsAppWebhookEvents,
): void {
  // This endpoint must be registered BEFORE the application-wide JSON parser.
  app.get(PATH, (req: Request, res: Response) => {
    const token = process.env.WHATSAPP_VERIFY_TOKEN;
    const mode = req.query["hub.mode"];
    const supplied = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (!token || mode !== "subscribe" || typeof supplied !== "string" ||
        typeof challenge !== "string" || !/^\d{1,128}$/.test(challenge)) {
      res.sendStatus(403); return;
    }
    const lhs = Buffer.from(supplied);
    const rhs = Buffer.from(token);
    if (lhs.length !== rhs.length || !timingSafeEqual(lhs, rhs)) {
      res.sendStatus(403); return;
    }
    res.type("text/plain").send(challenge);
  });

  app.post(
    PATH,
    express.raw({ type: "application/json", limit: "256kb" }),
    async (req: Request, res: Response) => {
      const body = req.body;
      const appSecret = process.env.WHATSAPP_APP_SECRET;
      if (!Buffer.isBuffer(body) || !appSecret ||
          !verifyWhatsAppSignature(body, req.get("x-hub-signature-256"), appSecret)) {
        res.sendStatus(403); return;
      }
      if (
        process.env.WHATSAPP_MODE !== "test" &&
        process.env.REAL_DATA_ADMISSION !== "true"
      ) {
        res.sendStatus(503); return;
      }
      let events: WhatsAppWebhookEvent[];
      try {
        events = parseWhatsAppWebhookEvents(
          JSON.parse(body.toString("utf8")),
          createHash("sha256").update(body).digest("hex"),
        );
      } catch {
        res.sendStatus(400); return;
      }
      if (!events.length) {
        res.sendStatus(200); return;
      }
      try {
        const result = await store(events);
        if (result.unmappedPhoneNumberIds.length) {
          res.sendStatus(409); return;
        }
        res.sendStatus(200);
      } catch {
        res.sendStatus(503);
      }
    },
  );
}
