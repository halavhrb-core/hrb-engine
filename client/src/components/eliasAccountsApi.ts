import type { GoogleItem } from "./eliasGoogleAccess";

export const providers = ["google", "microsoft"] as const;
export type Provider = (typeof providers)[number];
export type Service = "mail" | "files";
export const services: Service[] = ["mail", "files"];
export type Account = {
  state: "connected" | "disconnected" | "temporary" | "unavailable" | "expired" | "blocked";
  email?: string;
  version?: string;
  services?: Service[];
};
type Action =
  | { action: "connect"; services: Service[] }
  | { action: "status" }
  | { action: "disconnect"; version: string }
  | { action: "list"; service: Service; query: string; version: string };
export const errors: Record<string, string> = {
  temporary: "تعذّر التحقق الآن. أعد المحاولة دون إعادة الربط.",
  unavailable: "لم يكتمل إعداد الربط المحفوظ لهذه الجهة في مَدار.",
  invalid: "لم نتمكن من تأكيد التفويض. حاول من سفاري أو كروم.",
  changed: "تغيّرت حالة الحساب. راجع الحساب الظاهر ثم أعد المحاولة.",
  blocked: "لم تسمح الجهة بالوصول. راجع أذونات الحساب أو اختر خدمة واحدة.",
  cancelled: "أُلغيت الموافقة. بقيت اتصالاتك السابقة كما هي.",
  login: "سجّل الدخول إلى مَدار بالحساب الذي بدأت الربط منه.",
  expired: "انتهى الإذن أو سُحب. جدّد الموافقة لاستعادة الربط.",
};
export class RequestFailure extends Error {}
const stop = (): never => {
  throw new RequestFailure("temporary");
};
export async function accountCall(
  ...[id, body, signal]:
    | [Provider, Action, AbortSignal]
    | ["snapchat", { action: "connect" | "status" } | { action: "disconnect"; version: string }, AbortSignal]
) {
  const res = await fetch("/api/auth/owner/connections/" + id, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-hrb-owner": "1" },
    body: JSON.stringify(body),
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  const result = await res.json().catch(() => null);
  signal.throwIfAborted();
  if (res.status === 401 || (res.status === 403 && result?.error !== "origin"))
    throw new RequestFailure("owner");
  if (!res.ok)
    throw new RequestFailure(
      typeof result?.error === "string" && Object.hasOwn(errors, result.error) ? result.error : "temporary",
    );
  if (!result || typeof result !== "object") return stop();
  return result;
}
export function readAccount(data: Account): Account {
  if (!["connected", "disconnected", "expired", "blocked", "temporary", "unavailable"].includes(data.state))
    return stop();
  if (data.state === "disconnected" || data.state === "unavailable") return { state: data.state };
  if (data.state === "temporary" && !data.email) return { state: "temporary" };
  if (
    typeof data.email !== "string" ||
    data.email.length > 254 ||
    /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/u.test(data.email) ||
    !/^[^@]+@[^@]+\.[^@]+$/.test(data.email) ||
    typeof data.version !== "string" ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(data.version) ||
    !Array.isArray(data.services) ||
    !data.services.length ||
    new Set(data.services).size !== data.services.length ||
    !data.services.every((s) => services.includes(s))
  )
    return stop();
  return {
    state: data.state,
    email: data.email,
    version: data.version,
    services: services.filter((s) => data.services!.includes(s)),
  };
}
export function previewRows(value: unknown): GoogleItem[] {
  if (
    !Array.isArray(value) ||
    value.length > 8 ||
    value.some((r) => !r || !["id", "title", "detail", "text"].every((k) => typeof r[k] === "string"))
  )
    return stop();
  return value;
}
export function consentPage(id: Provider, raw: unknown, selected: Service[]): string {
  if (typeof raw !== "string" || raw.length > 4096) return stop();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return stop();
  }
  const params = url.searchParams;
  const google = id === "google";
  const wanted = google
    ? ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/drive.readonly"]
    : ["Mail.ReadBasic", "Files.Read"];
  const scopes = selected.map((s) => wanted[services.indexOf(s)]);
  if (!google) scopes.push("User.Read", "offline_access");
  const actual = (params.get("scope") || "").split(" ");
  const callback = "https://hrb.it.com/api/auth/" + (google ? "callback/google" : "microsoft/callback");
  const allowed = [
    "client_id",
    "response_type",
    "scope",
    "state",
    "redirect_uri",
    "code_challenge",
    "code_challenge_method",
    "prompt",
    "login_hint",
    ...(google ? ["hl", "access_type", "include_granted_scopes"] : ["ui_locales", "response_mode"]),
  ];
  if (
    url.username ||
    url.password ||
    url.hash ||
    [...params.keys()].some((k) => !allowed.includes(k) || params.getAll(k).length !== 1) ||
    !/^elias1_[\w-]{43}$/.test(params.get("state") ?? "") ||
    !/^[\w-]{43}$/.test(params.get("code_challenge") ?? "") ||
    params.get("response_type") !== "code" ||
    params.get("prompt") !== "consent" ||
    params.get("code_challenge_method") !== "S256" ||
    params.get("redirect_uri") !== callback ||
    !selected.length ||
    actual.length !== scopes.length ||
    scopes.some((s) => !actual.includes(s))
  )
    return stop();
  const client = params.get("client_id") ?? "";
  if (
    google
      ? url.origin !== "https://accounts.google.com" ||
        url.pathname !== "/o/oauth2/v2/auth" ||
        !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(client) ||
        params.get("access_type") !== "offline" ||
        params.get("include_granted_scopes") !== "false"
      : url.origin !== "https://login.microsoftonline.com" ||
        !/^\/[a-zA-Z0-9-]+\/oauth2\/v2\.0\/authorize$/.test(url.pathname) ||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(client) ||
        params.get("response_mode") !== "query"
  )
    return stop();
  return url.href;
}

// Only insert when the server still recognizes the reviewed service and consent.
export function sameConsent(previous: Account, current: Account, service: Service) {
  return previous.state === "connected" && current.state === "connected" &&
    !!previous.version && previous.version === current.version &&
    !!previous.email && previous.email === current.email &&
    previous.services?.includes(service) === true && current.services?.includes(service) === true;
}

const dedicated = new Set([
  "snapchat", "googlemaps", "eliasops", "gemini/google", "gmail", "googlegmail", "googledrive", "drive", "gmail/drive",
]);
export function hasDedicatedCard(id: string) {
  return dedicated.has(id.toLowerCase().replace(/[\s_-]+/g, ""));
}


// Deep links focus an action. Visiting a URL can never begin authorization or read content.
export const accountTargets = ["components", "google", "gmail", "drive", "microsoft", "snapchat", "google_maps"] as const;
export function accountTarget(search: string) {
  const choice = new URLSearchParams(search).getAll("connect");
  return choice.length === 1 ? accountTargets.find((id) => id === choice[0]) : undefined;
}
