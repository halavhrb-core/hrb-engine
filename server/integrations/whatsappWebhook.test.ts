import { createHmac } from "node:crypto";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { registerWhatsAppWebhook } from "./whatsappWebhook";
import { sendWhatsAppMessage } from "./whatsapp";

const keys = ["WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_MODE", "WHATSAPP_API_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_GRAPH_VERSION", "WHATSAPP_TEST_RECIPIENTS"] as const;
afterEach(() => { for (const key of keys) delete process.env[key]; });

describe("WhatsApp test integration", () => {
  it("verifies challenge and refuses invalid signed payloads", async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "example-token";
    process.env.WHATSAPP_APP_SECRET = "example-secret";
    const app = express();
    registerWhatsAppWebhook(app);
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
      const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
      const signature = `sha256=${createHmac("sha256", "example-secret").update(body).digest("hex")}`;
      expect((await fetch(root, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": signature }, body })).status).toBe(200);
      expect((await fetch(root, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": signature }, body: body + " " })).status).toBe(403);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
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
