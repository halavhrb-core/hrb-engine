import { createHash } from "node:crypto";

/** Server-side WhatsApp Cloud API adapter. Fail closed until Meta test credentials are set. */
const PHONE = /^\d{8,15}$/;
const GRAPH_VERSION = /^v\d+\.\d+$/;
const TEMPLATE = /^[a-z0-9_]{1,128}$/;
const SHA256 = /^[0-9a-f]{64}$/;

type Result = { success: boolean; messageId?: string; error?: string };

export async function sendWhatsAppMessage(
  to: string,
  template: string,
  params: Record<string, string>,
): Promise<Result> {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const version = process.env.WHATSAPP_GRAPH_VERSION;
  const allowed = (process.env.WHATSAPP_TEST_RECIPIENTS ?? "").split(",").map(v => v.trim());
  const allowedTemplates = new Set(
    (process.env.WHATSAPP_TEST_TEMPLATES ?? "")
      .split(",")
      .map(value => value.trim())
      .filter(value => TEMPLATE.test(value)),
  );
  const approvedPayloads = new Set(
    (process.env.WHATSAPP_TEST_PAYLOAD_SHA256 ?? "")
      .split(",")
      .map(value => value.trim())
      .filter(value => SHA256.test(value)),
  );
  if (process.env.WHATSAPP_MODE !== "test" || !token || !phoneId || !version || !GRAPH_VERSION.test(version)) {
    return { success: false, error: "WHATSAPP_TEST_NOT_CONFIGURED" };
  }
  if (!PHONE.test(to) || !allowed.includes(to) || !/^\d+$/.test(phoneId)) {
    return { success: false, error: "RECIPIENT_NOT_ALLOWED" };
  }
  if (!TEMPLATE.test(template) || Object.keys(params).length > 10 ||
      Object.values(params).some(v => typeof v !== "string" || v.length > 256)) {
    return { success: false, error: "INVALID_TEMPLATE" };
  }
  if (!allowedTemplates.has(template)) {
    return { success: false, error: "TEMPLATE_NOT_APPROVED" };
  }
  const body = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: template,
      language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US" },
      ...(Object.keys(params).length ? { components: [{ type: "body", parameters: Object.values(params).map(text => ({ type: "text", text })) }] } : {}),
    },
  };
  const payloadSha256 = createHash("sha256")
    .update(JSON.stringify(body))
    .digest("hex");
  if (!approvedPayloads.has(payloadSha256)) {
    return { success: false, error: "PAYLOAD_NOT_APPROVED" };
  }
  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { success: false, error: `META_HTTP_${response.status}` };
    const data = await response.json() as { messages?: Array<{ id?: string }> };
    const messageId = data.messages?.[0]?.id;
    return messageId ? { success: true, messageId } : { success: false, error: "META_MISSING_MESSAGE_ID" };
  } catch {
    return { success: false, error: "META_UNAVAILABLE" };
  }
}

export async function sendOtpViaWhatsApp(phone: string, code: string): Promise<boolean> {
  const approvedTemplate = process.env.WHATSAPP_OTP_TEMPLATE;
  if (!approvedTemplate || !/^\d{4,8}$/.test(code)) return false;
  return (await sendWhatsAppMessage(phone, approvedTemplate, { code })).success;
}
