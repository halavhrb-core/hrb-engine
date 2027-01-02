import type { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { businessOwner } from "../auth/businessOwner";
import { recordAuditEvent } from "../auth/auditRecorder";
import { geminiRejection, ownerGeminiEndpoint } from "../auth/ownerAiGateway";
import { assertOwnerChatTextAllowed, ownerChatOptedIn } from "./privacyGate";

type Receipt = { code: string; receipt?: string };
type Bridge = (prompt: string, challenge: string, signal: AbortSignal) => Promise<Receipt>;

// No tools, attachments, history, user IDs or free-form input. The model must
// actually return this call's challenge, rather than simply expose metadata.
async function googleEcho(prompt: string, challenge: string, signal: AbortSignal): Promise<Receipt> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return { code: "NOT_CONFIGURED" };
  const response = await fetch(ownerGeminiEndpoint + ":generateContent", {
    method: "POST", redirect: "error", signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 128 },
    }),
  });
  if (!response.ok) {
    return { code: geminiRejection(response.status, await response.json().catch(() => null)) };
  }
  if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
    await response.body?.cancel();
    return { code: "UNVERIFIED" };
  }
  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  const verified = Array.isArray(data?.candidates) && data.candidates.length === 1 &&
    candidate?.finishReason === "STOP" && Array.isArray(parts) && parts.length === 1 &&
    parts[0]?.thought !== true && typeof parts[0]?.text === "string" &&
    parts[0].text.trim() === challenge;
  return { code: verified ? "VERIFIED" : "UNVERIFIED" };
}

export function registerOwnerConnectionProbe(router: Router, signedEcho: Bridge) {
  // As for the metadata test, throttle by authenticated owner on this instance.
  // Never permit a second in-flight call even if the upstream stalls.
  const nextAttempt = new Map<string, number>();
  router.post("/verify", async (req, res) => {
    const fail = (status: number, code: string) => res.status(status).json({ ok: false, code });
    if (req.get("origin") !== "https://hrb.it.com" || !req.is("application/json") ||
        (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin"))
      return void fail(403, "ORIGIN_DENIED");
    delete req.headers.authorization;
    const actor = await businessOwner(req);
    if (!actor) return void fail(403, "PLATFORM_OWNER_ONLY");

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(req.query).length ||
        Object.keys(body).some(k => k !== "provider" && k !== "externalProcessingApproved") ||
        (body.provider !== "gemini" && body.provider !== "n8n"))
      return void fail(400, "INVALID_REQUEST");
    if (body.externalProcessingApproved !== true) return void fail(403, "CONSENT_REQUIRED");
    const provider: "gemini" | "n8n" = body.provider;
    if (!ownerChatOptedIn()) return void res.status(503).json({ ok: false, provider, code: "NOT_CONFIGURED" });
    const slot = actor.id + "/" + provider;
    if ((nextAttempt.get(slot) ?? 0) > Date.now())
      return void res.status(429).json({ ok: false, provider, code: "RATE_LIMITED" });
    nextAttempt.set(slot, Infinity);

    const disconnect = new AbortController();
    const abort = () => disconnect.abort();
    res.once("close", abort);
    let outcome: Receipt;
    try {
      const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(40_000)]);
      const challenge = "MADAR-ELIAS-" + Array.from(randomBytes(12),
        b => String.fromCharCode(65 + b % 26)).join("");
      const prompt = "لا تستخدم أي أداة. أعد هذا النص وحده حرفيًا " + challenge;
      assertOwnerChatTextAllowed(prompt, true);
      outcome = await (provider === "gemini" ? googleEcho : signedEcho)(prompt, challenge, signal);
    } catch {
      outcome = { code: "UNAVAILABLE" };
    } finally {
      nextAttempt.set(slot, Date.now() + 30_000);
      res.off("close", abort);
    }
    const ok = outcome.code === "VERIFIED";
    await recordAuditEvent({
      tenantId: "platform", userId: actor.id, correlationId: randomUUID(),
      action: "owner_elias_connection_check", entityType: "ai_provider",
      auditStatus: ok ? "success" : "failure", metadata: { provider, ...outcome },
    });
    if (!res.destroyed) res.json({ ok, provider, ...outcome });
  });
}
