import type { Router } from "express";
import { randomUUID } from "node:crypto";
import { businessOwner } from "./businessOwner";
import { recordAuditEvent } from "./auditRecorder";
import { identityClientId } from "./googleIdentity";

// Server-owned credentials stay in Secret Manager. This endpoint only reads
// model metadata. It has no tenant, user prompt, write or generation path.
const model = "gemini-3.1-flash-lite";
const resource = "models/" + model;
export const ownerGeminiEndpoint = "https://generativelanguage.googleapis.com/v1beta/" + resource;

// Return only a closed set of local status codes. Provider text, metadata,
// resource identifiers and authentication material must never enter the UI or audit.
export function geminiRejection(status: number, payload: unknown): string {
  if (status === 429) return "RATE_LIMITED";
  if (status === 404) return "MODEL_UNAVAILABLE";
  if (![400, 401, 402, 403].includes(status)) return "UNAVAILABLE";
  const err = (payload as { error?: { details?: unknown; message?: unknown } } | null)?.error;
  const details = Array.isArray(err?.details) ? err.details : [];
  for (const info of details) {
    if (info?.["@type"] !== "type.googleapis.com/google.rpc.ErrorInfo") continue;
    switch (info.reason) {
      case "SERVICE_DISABLED": return "SERVICE_DISABLED";
      case "API_KEY_INVALID": case "API_KEY_EXPIRED": return "KEY_REJECTED";
      case "API_KEY_SERVICE_BLOCKED": return "KEY_SCOPE";
      case "API_KEY_IP_ADDRESS_BLOCKED": case "API_KEY_HTTP_REFERRER_BLOCKED":
      case "API_KEY_ANDROID_APP_BLOCKED": case "API_KEY_IOS_APP_BLOCKED":
        return "KEY_SOURCE";
      case "BILLING_DISABLED": case "BILLING_NOT_ACTIVE": return "PROJECT_BILLING";
      case "FREE_TIER_VERIFICATION_REQUIRED": return "PROJECT_VERIFICATION";
      case "CONSUMER_SUSPENDED": return "PROJECT_RESTRICTED";
    }
  }
  const message = typeof err?.message === "string" ? err.message.slice(0, 1200) : "";
  if (/API key (?:was|has been) reported as leaked/i.test(message)) return "KEY_REPORTED";
  if (/FREE_TIER_VERIFICATION_REQUIRED/i.test(message)) return "PROJECT_VERIFICATION";
  if (/user location is not supported/i.test(message)) return "LOCATION_UNAVAILABLE";
  if (status === 402) return "PROJECT_BILLING";
  if (status === 401) return "AUTH_FAILED";
  return status === 403 ? "ACCESS_DENIED" : "UNAVAILABLE";
}

async function checkModel(key: string) {
  try {
    const response = await fetch(ownerGeminiEndpoint, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json", "x-goog-api-key": key },
    });
    if (!response.ok)
      return geminiRejection(response.status, await response.json().catch(() => null));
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

  // A setup hint is neither a successful account link nor a grant.
  router.get("/owner/google/setup", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("Referrer-Policy", "no-referrer");
    if (!(await businessOwner(req))) return void res.status(403).json({ error: "OWNER_ONLY" });
    const setup = identityClientId().startsWith("933480943206-jpip") &&
      !process.env.HRB_OWNER_GOOGLE_CLIENT_SECRET?.trim() &&
      !process.env.HRB_ELIAS_GOOGLE_CLIENT_SECRET?.trim();
    res.json({ step: setup ? "configure_madar" : "review" });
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
