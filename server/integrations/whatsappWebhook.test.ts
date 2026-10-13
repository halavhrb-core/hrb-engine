import { createHmac } from "node:crypto";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseWhatsAppWebhookEvents,
  registerWhatsAppWebhook,
} from "./whatsappWebhook";
import { sendWhatsAppMessage } from "./whatsapp";

const keys = ["WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_MODE", "WHATSAPP_API_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_GRAPH_VERSION", "WHATSAPP_TEST_RECIPIENTS", "REAL_DATA_ADMISSION"] as const;
afterEach(() => { for (const key of keys) delete process.env[key]; });

const payload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "900001",
    changes: [{
      field: "messages",
      value: {
        metadata: { phone_number_id: "15550009999" },
        messages: [{
          id: "wamid.test.1",
          from: "15550000001",
          timestamp: "1791928800",
          type: "text",
          text: { body: "رسالة اختبار" },
        }],
      },
    }],
  }],
};

describe("WhatsApp test integration", () => {
  it("verifies challenge, signature and persists one normalized event", async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "example-token";
    process.env.WHATSAPP_APP_SECRET = "example-secret";
    process.env.WHATSAPP_MODE = "test";
    const received: unknown[] = [];
    const app = express();
    registerWhatsAppWebhook(app, async events => {
      received.push(...events);
      return { inserted: events.length, deduplicated: 0, unmappedPhoneNumberIds: [] };
    });
    app.use(express.json({ limit: "50mb" }));
    const server = app.listen(0);
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing test port");
      const root = `http://127.0.0.1:${address.port}/api/integrations/whatsapp/webhook`;
      const good = await fetch(`${root}?hub.mode=subscribe&hub.verify_token=example-token&hub.challenge=1234`);
      expect(good.status).toBe(200);
      expect(await good.text()).toBe("1234");
      expect((await fetch(`${root}?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1234`)).status).toBe(403);
      const body = JSON.stringify(payload);
      const signature = `sha256=${createHmac("sha256", "example-secret").update(body).digest("hex")}`;
      expect((await fetch(root, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": signature }, body })).status).toBe(200);
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({
        eventId: "wamid.test.1",
        phoneNumberId: "15550009999",
        senderWaId: "15550000001",
        content: "رسالة اختبار",
      });
      expect((await fetch(root, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": signature }, body: body + " " })).status).toBe(403);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("normalizes a replay to the same durable event identity", () => {
    const first = parseWhatsAppWebhookEvents(payload, "a".repeat(64));
    const second = parseWhatsAppWebhookEvents(payload, "a".repeat(64));
    expect(first).toHaveLength(1);
    expect(first[0].eventId).toBe(second[0].eventId);
  });

  it("fails closed when the receiving phone is not mapped", async () => {
    process.env.WHATSAPP_APP_SECRET = "example-secret";
    process.env.WHATSAPP_MODE = "test";
    const app = express();
    registerWhatsAppWebhook(app, async () => ({
      inserted: 0,
      deduplicated: 0,
      unmappedPhoneNumberIds: ["15550009999"],
    }));
    const server = app.listen(0);
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing test port");
      const root = `http://127.0.0.1:${address.port}/api/integrations/whatsapp/webhook`;
      const body = JSON.stringify(payload);
      const signature = `sha256=${createHmac("sha256", "example-secret").update(body).digest("hex")}`;
      expect((await fetch(root, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": signature }, body })).status).toBe(409);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("never sends without explicit test configuration and recipient allowlist", async () => {
    expect((await sendWhatsAppMessage("15550000001", "hello_world", {})).success).toBe(false);
    Object.assign(process.env, {
      WHATSAPP_MODE: "test", WHATSAPP_API_TOKEN: "test", WHATSAPP_PHONE_ID: "123456",
      WHATSAPP_GRAPH_VERSION: "v23.0", WHATSAPP_TEST_RECIPIENTS: "15550000001",
    });
    expect(await sendWhatsAppMessage("15550000002", "hello_world", {})).toEqual({ success: false, error: "RECIPIENT_NOT_ALLOWED" });
  });
});
