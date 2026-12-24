import { randomUUID } from "node:crypto";
import type { Request, Router } from "express";
import { sdk } from "../_core/sdk";
import { recordAuditEvent } from "./auditRecorder";
import { isPlatformOwnerIdentity } from "./platformOwner";
import { deliverMail, emailReadiness } from "./mailDelivery";

async function owner(req: Request) {
  if (process.env.HRB_APP_SCOPE !== "business") return null;
  const principal = await sdk.authenticateRequest(req).catch(() => null);
  if (!principal || principal.isCron || principal.status !== "active" ||
      principal.tenantId !== "platform" || !isPlatformOwnerIdentity(principal)) return null;
  return principal;
}

// A local inventory only. Never return credentials, identifiers or destinations.
// Meta test settings cannot activate subscriber sign-in.
function whatsappReadiness() {
  const env = process.env;
  return {
    enabled: false,
    testMode: env.WHATSAPP_MODE === "test",
    sender: !!env.WHATSAPP_API_TOKEN?.trim() &&
      /^\d+$/.test(env.WHATSAPP_PHONE_ID ?? "") &&
      /^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION ?? ""),
    webhook: !!env.WHATSAPP_VERIFY_TOKEN?.trim() && !!env.WHATSAPP_APP_SECRET?.trim(),
    template: /^[a-z0-9_]{1,128}$/.test(env.WHATSAPP_OTP_TEMPLATE ?? ""),
    recipients: (env.WHATSAPP_TEST_RECIPIENTS ?? "").split(",")
      .some(number => /^\d{8,15}$/.test(number.trim())),
  };
}

// This endpoint never accepts an address or credentials. The browser can
// request one fixed test message to the signed-in owner's Google mailbox.
export function registerOwnerMail(router: Router) {
  const cooldown = new Map<number, number>();
  router.get("/owner/mail", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const actor = await owner(req);
    if (!actor) return void res.status(403).json({ error: "OWNER_ONLY" });
    const ready = emailReadiness();
    res.json({
      ...ready,
      canTest: !!ready.provider && actor.oauthProvider === "google" && !!actor.email,
      whatsapp: whatsappReadiness(),
    });
  });

  router.post("/owner/mail/test", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.get("origin") !== "https://hrb.it.com" || !req.is("application/json") ||
        (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin"))
      return void res.status(403).json({ error: "ORIGIN_DENIED" });
    if (!req.body || Array.isArray(req.body) || Object.keys(req.body).length !== 0)
      return void res.status(400).json({ error: "NO_INPUT_EXPECTED" });
    const actor = await owner(req);
    if (!actor?.email || actor.oauthProvider !== "google")
      return void res.status(403).json({ error: "OWNER_ONLY" });
    const { provider } = emailReadiness();
    if (!provider) return void res.status(503).json({ error: "MAIL_NOT_CONFIGURED" });
    const now = Date.now();
    if ((cooldown.get(actor.id) ?? 0) > now)
      return void res.status(429).json({ error: "WAIT_BEFORE_RETRY" });
    cooldown.set(actor.id, now + 60_000);
    const receipt = randomUUID();
    const accepted = await deliverMail(actor.email, {
      subject: "مَدار الأعمال | اختبار البريد",
      text: "هذه رسالة اختبار طلبتها من لوحة مالك مَدار. لا تحتوي على رمز دخول. مرجع الاختبار " + receipt,
    }, "madar-test/" + receipt, true);
    await recordAuditEvent({
      userId: actor.id, action: "owner_mail_test", entityType: "auth",
      auditStatus: accepted ? "success" : "failure",
      correlationId: receipt, metadata: { provider, accepted },
    }).catch(() => console.error("[Madar mail] Audit unavailable"));
    if (!accepted) return void res.status(502).json({ error: "MAIL_NOT_ACCEPTED" });
    res.status(202).json({ accepted: true, receipt });
  });
}
