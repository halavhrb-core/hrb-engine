import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

// Dedicated authentication template only. Never enable the generic message sender.
function settings() {
  const e = process.env;
  if (e.HRB_APP_SCOPE !== "business" ||
      (e.VITE_HRB_APP_SCOPE && e.VITE_HRB_APP_SCOPE !== "business") ||
      (e.K_SERVICE && e.K_SERVICE !== "hrb-engine") ||
      e.HRB_MADAR_WHATSAPP_LOGIN !== "enabled" || e.WHATSAPP_MODE !== "production") return;
  const token = e.WHATSAPP_API_TOKEN?.trim();
  const sender = e.WHATSAPP_PHONE_ID?.trim();
  const version = e.WHATSAPP_GRAPH_VERSION;
  const template = e.WHATSAPP_OTP_TEMPLATE;
  const language = e.WHATSAPP_TEMPLATE_LANGUAGE || "ar";
  if (!token || token.length < 20 || /\s|[<>]/.test(token) ||
      !sender || !/^\d{5,24}$/.test(sender) ||
      !version || !/^v[1-9]\d?\.\d$/.test(version) ||
      !template || !/^[a-z0-9_]{1,128}$/.test(template) ||
      !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language)) return;
  return { token, sender, version, template, language };
}
export function whatsappConfigured() { return !!settings(); }

function proof(id: string, code: string) {
  const key = process.env.HRB_ENCRYPTION_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw Error("PHONE_KEY_REQUIRED");
  return createHmac("sha256", Buffer.from(key,"hex"))
    .update("HRB.whatsapp-login.v1:" + id + ":" + code).digest();
}

export function newWhatsAppChallenge(id: string) {
  const code = randomInt(1_000_000).toString().padStart(6,"0");
  return { code, mac: proof(id, code).toString("hex") };
}
export function matchesWhatsApp(id: string, code: string, mac: unknown) {
  return typeof mac === "string" && /^[0-9a-f]{64}$/.test(mac) &&
    /^\d{6}$/.test(code) && timingSafeEqual(proof(id, code), Buffer.from(mac, "hex"));
}

export async function deliverWhatsAppCode(phone: string, code: string): Promise<boolean> {
  const cfg = settings();
  if (!cfg || !/^\+9665\d{8}$/.test(phone) || !/^\d{6}$/.test(code)) return false;
  const parameters = [{ type: "text", text: code }];
  try {
    const response = await fetch("https://graph.facebook.com/" + cfg.version + "/" + cfg.sender + "/messages", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type":"application/json", Authorization:"Bearer " + cfg.token },
      body: JSON.stringify({
        messaging_product:"whatsapp", to:phone.slice(1), type:"template",
        template: { name:cfg.template, language:{ code:cfg.language }, components:[
          { type:"body", parameters }, { type:"button", sub_type:"url", index:"0", parameters },
        ] },
      }),
    });
    if (!response.ok) return false;
    const receipt = await response.json() as { messages?: { id?: string }[] };
    const id = receipt.messages?.[0]?.id;
    return receipt.messages?.length === 1 && typeof id === "string" && /^wamid\.\S+$/.test(id);
  } catch { return false; }
}
