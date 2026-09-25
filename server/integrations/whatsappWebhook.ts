import { createHmac, timingSafeEqual } from "node:crypto";
import express, { type Express, type Request, type Response } from "express";

const PATH = "/api/integrations/whatsapp/webhook";

export function verifyWhatsAppSignature(body: Buffer, header: string | undefined, secret: string): boolean {
  if (!secret || !header || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const actual = Buffer.from(header.slice(7), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function registerWhatsAppWebhook(app: Express): void {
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
    if (lhs.length !== rhs.length || !timingSafeEqual(lhs, rhs)) { res.sendStatus(403); return; }
    res.type("text/plain").send(challenge);
  });

  app.post(PATH, express.raw({ type: "application/json", limit: "256kb" }), (req: Request, res: Response) => {
    const body = req.body;
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (!Buffer.isBuffer(body) || !appSecret ||
        !verifyWhatsAppSignature(body, req.get("x-hub-signature-256"), appSecret)) {
      res.sendStatus(403); return;
    }
    try {
      const event = JSON.parse(body.toString("utf8")) as { object?: string };
      if (event.object !== "whatsapp_business_account") { res.sendStatus(400); return; }
      // Test phase acknowledges signed events without retaining message content.
      // Persistence and automated replies need an approved tenant/phone mapping.
      res.sendStatus(200);
    } catch { res.sendStatus(400); }
  });
}
