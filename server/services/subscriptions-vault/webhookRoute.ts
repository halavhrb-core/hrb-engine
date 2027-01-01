import express, { type Express, type Request, type Response } from "express";
import { getDb } from "../../db";
import { ingestSignedReceipt } from "./vaultService";

const PATH = "/api/subscriptions-vault/receipts";

export function registerSubscriptionsVaultWebhook(app: Express): void {
  app.post(
    PATH,
    express.raw({ type: "application/json", limit: "256kb" }),
    async (req: Request, res: Response) => {
      const body = req.body;
      if (!Buffer.isBuffer(body)) {
        res.status(400).json({ status: "BLOCKED", reason: "RAW_BODY_REQUIRED" });
        return;
      }
      const rawBody = body.toString("utf8");
      const db = await getDb();
      if (!db) {
        res.status(503).json({ status: "BLOCKED", reason: "DATABASE_UNAVAILABLE" });
        return;
      }
      try {
        const result = await ingestSignedReceipt(db, rawBody, req.get("x-hrb-vault-signature"), process.env.HRB_VAULT_WEBHOOK_SECRET);
        const code = result.status === "OK" ? 200 : result.status === "DUPLICATE" ? 200 : result.status === "BLOCKED_MISSING_ENV" ? 503 : 403;
        res.status(code).json({
          status: result.status,
          connected: result.connected,
          rawHash: result.rawHash,
          reason: result.reason,
          errorFingerprint: result.errorFingerprint,
        });
      } catch {
        res.status(503).json({ status: "BLOCKED", reason: "RECEIPT_PERSIST_FAILED" });
      }
    },
  );
}
