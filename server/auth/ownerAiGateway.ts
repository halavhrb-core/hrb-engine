import type { Router } from "express";
import { randomUUID } from "node:crypto";
import { businessOwner } from "./businessOwner";
import { recordAuditEvent } from "./auditRecorder";
import { identityClientId } from "./googleIdentity";

// Server-owned credentials stay in Secret Manager. This endpoint only reads
// model metadata. It has no tenant, user prompt, write or generation path.
const model = "gemini-3.1-flash-lite";
const resource = "models/" + model;
const endpoint = "https://generativelanguage.googleapis.com/v1beta/" + resource;

async function checkModel(key: string) {
  try {
    const response = await fetch(endpoint, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json", "x-goog-api-key": key },
    });
    if (response.status === 429) return "RATE_LIMITED";
    if (response.status === 401 || response.status === 403) return "AUTH_FAILED";
    if (response.status === 404) return "MODEL_UNAVAILABLE";
    if (!response.ok) return "UNAVAILABLE";
    const data = await response.json();
    return data?.name === resource && Array.isArray(data.supportedGenerationMethods)
      && data.supportedGenerationMethods.includes("generateContent") ? "VERIFIED" : "MODEL_UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

export function registerOwnerAiGateway(router: Router) {
  // Read the public client ID without creating a sign-in challenge or granting access.
  router.get("/owner/google/config", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!(await businessOwner(req))) return void res.status(403).json({ error: "OWNER_ONLY" });
    const clientId = identityClientId() || null;
    res.json({ configured: clientId !== null, clientId });
  });

  const nextAttempt = new Map<number, number>();
  router.get("/owner/ai", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!(await businessOwner(req))) return void res.status(403).json({ error: "OWNER_ONLY" });
    res.json({ model, configured: !!process.env.GEMINI_API_KEY?.trim(), metadataOnly: true });
  });

  router.post("/owner/ai/test", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.get("origin") !== "https://hrb.it.com" || !req.is("application/json") ||
        (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin"))
      return void res.status(403).json({ error: "ORIGIN_DENIED" });
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).length || Object.keys(req.query).length)
      return void res.status(400).json({ error: "NO_INPUT_EXPECTED" });
    const actor = await businessOwner(req);
    if (!actor) return void res.status(403).json({ error: "OWNER_ONLY" });
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) return void res.status(503).json({ code: "NOT_CONFIGURED" });
    const now = Date.now();
    if ((nextAttempt.get(actor.id) ?? 0) > now)
      return void res.status(429).json({ code: "WAIT" });
    nextAttempt.set(actor.id, now + 30_000);
    const code = await checkModel(key);
    const verified = code === "VERIFIED";
    const receipt = randomUUID();
    await recordAuditEvent({ tenantId: "platform", userId: actor.id, correlationId: receipt,
      action: "owner_gemini_model_check", entityType: "ai_provider",
      auditStatus: verified ? "success" : "failure", metadata: { model, code } });
    res.json({ code, model, verified, receipt, checkedAt: new Date().toISOString() });
  });
}
