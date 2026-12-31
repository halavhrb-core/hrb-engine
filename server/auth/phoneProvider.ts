// Taqnyat Verify. Never send a token, destination or response to a log.
const endpoint = "https://api.taqnyat.sa/verify.php";
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function normalizeSaudiMobile(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const compact = value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[\s()-]/g, "");
  const match = /^(?:0|\+966|00966|966)?(5\d{8})$/.exec(compact);
  return match ? "+966" + match[1] : null;
}

function settings() {
  const apiKey = process.env.TAQNYAT_API_KEY?.trim();
  const sender = process.env.TAQNYAT_SENDER?.trim();
  if (process.env.HRB_PHONE_LOGIN_ENABLED !== "true" || !apiKey || !sender ||
      /[\s\x00-\x1f\x7f]/.test(apiKey) || /[\r\n]/.test(sender) ||
      [apiKey, sender].some(value => /^(?:[<[*]|change.?me|placeholder|example|your[_ -]|undefined|null)/i.test(value))) return null;
  return { apiKey, sender };
}

export function phoneProviderConfigured(): boolean {
  return settings() !== null;
}

async function submit(phone: string, requestId: string, code?: string): Promise<boolean> {
  const config = settings();
  if (!config || !/^\+9665\d{8}$/.test(phone) || !idPattern.test(requestId)) return false;
  try {
    const result = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5_000),
      headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify([{
        ...config, method: "sms", lang: "ar", numbers: [phone.slice(1)], requestId,
        ...(code === undefined ? {} : { activeKey: code }),
      }]),
    });
    // Codes 13/19 ("already verified") do not prove possession for this challenge.
    return result.ok && (await result.text()).trim() === (code === undefined ? "5" : "10");
  } catch {
    return false;
  }
}

export function sendPhoneChallenge(phone: string, requestId: string): Promise<boolean> {
  return submit(phone, requestId);
}

export async function verifyPhoneChallenge(phone: string, requestId: string, code: string): Promise<boolean> {
  if (typeof code !== "string" || !/^\d{4,8}$/.test(code)) return false;
  return submit(phone, requestId, code);
}
