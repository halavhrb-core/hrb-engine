import { accountCall, consentPage, readAccount, RequestFailure, type Provider, type Service } from "./eliasAccountsApi";

export type Channel = "gemini" | "n8n";

export function channelTarget(search: string) {
  const values = new URLSearchParams(search).getAll("connect");
  if (values.length === 1 && (values[0] === "gemini" || values[0] === "n8n")) return values[0];
}

// This only selects visible buttons. Never interpret a model reply, supplied URL,
// or a query parameter as an instruction to send a message or grant access.
export function ownerIntent(question: string) {
  const normalized = question.toLowerCase().normalize("NFKD")
    .replace(/[\u0640\u064b-\u065f\u0670]/gu, "").replace(/٨/g, "8");
  const declined = /(?:^|[\s،.])(?:لا\s+(?:ا|ت|ي)|دون\s+|بدون\s+|عدم\s+|الغاء|الغ |افصل|فصل|اوقف|تعطيل)|\b(?:do not|don't|disconnect|unlink|cancel|disable)\b/iu.test(normalized);
  const text = declined ? "" : normalized;
  const login = /دخول|ادخل|افتح|sign[ -]?in|log[ -]?in/u.test(text);
  const link = /ربط|وصل|اتصل|توصيل|تفعيل|فعل|صلاحيات|تفويض|connect|link\b/u.test(text);
  const gemini = /جيميني|جيميناي|جيمناي|جيمني|جمني|جيماني|حمني|gemini/u.test(text);
  const n8n = /n\s*8\s*n|ان\s*(?:8|ايت|ثماني[ةه])\s*ان/u.test(text);
  const gmail = /جيميل|جمايل|جي ميل|gmail/u.test(text);
  const onedrive = /ون\s*درايف|one\s*drive/u.test(text);
  const drive = /درايف|\bdrive\b/u.test(text.replace(/ون\s*درايف|one\s*drive/gu, ""));
  const outlook = /اوت\s*لوك|outlook/u.test(text);
  const google = /جوجل|قوقل|غوغل|google/u.test(text) && !gemini && !/خرايط|maps/u.test(text);
  const microsoft = /مايكروسوفت|ميكروسوفت|microsoft/u.test(text);
  const agents = /وكيل|وكلاء|مختص|استدع|استدعاء|كلف|agent\b/u.test(text);
  const build = /ابني?\s|بناء|برمج|تطوير|طور |انش[ايء]|\bbuild\b/u.test(text);
  const execute = build || /نفذ|تنفيذ|صيانه|صيانة|تشغيل|\bexecute\b/u.test(text);
  const accounts: { provider: Provider; service: Service; label: "Gmail" | "Drive" | "Outlook" | "OneDrive" }[] = [];
  if (link || login) {
    if (gmail || (google && !drive)) accounts.push({ provider: "google", service: "mail", label: "Gmail" });
    if (drive || (google && !gmail)) accounts.push({ provider: "google", service: "files", label: "Drive" });
    if (outlook || (microsoft && !onedrive)) accounts.push({ provider: "microsoft", service: "mail", label: "Outlook" });
    if (onedrive || (microsoft && !outlook)) accounts.push({ provider: "microsoft", service: "files", label: "OneDrive" });
  }
  return { gemini, n8n, login, link, accounts, agents, build, execute };
}

export async function verifyChannel(provider: Channel, signal: AbortSignal) {
  const response = await fetch("/api/owner/chat/verify", {
    method: "POST", credentials: "same-origin", mode: "same-origin",
    cache: "no-store", redirect: "error", referrerPolicy: "same-origin", signal,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ provider, externalProcessingApproved: true }),
  });
  if (response.status === 401 || response.status === 403) throw new RequestFailure("owner");
  const data = /^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")
    ? await response.json().catch(() => null) : null;
  signal.throwIfAborted();
  const receipt = typeof data?.receipt === "string" && /^[1-9]\d{0,19}$/.test(data.receipt)
    ? data.receipt as string : undefined;
  if (response.ok && data?.provider === provider && data.ok === true && data.code === "VERIFIED" &&
      (provider === "gemini" || receipt)) return { ok: true as const, receipt };
  return { ok: false as const, code: typeof data?.code === "string" ? data.code as string : "UNVERIFIED" };
}

// Check the existing grant first. Adding a second scope, switching the account or
// renewing a saved grant must use the account sheet, with its own explicit consent.
export async function connectService(provider: Provider, service: Service, signal: AbortSignal) {
  const account = readAccount(await accountCall(provider, { action: "status" }, signal));
  if (account.state === "connected" && account.services?.includes(service)) return { state: "connected" } as const;
  if (account.state === "unavailable" || account.state === "temporary") throw new RequestFailure(account.state);
  if (account.state !== "disconnected") return { state: "review" } as const;
  const services = [service];
  const response = await accountCall(provider, { action: "connect", services }, signal);
  return { state: "consent", url: consentPage(provider, response.url, services) } as const;
}
