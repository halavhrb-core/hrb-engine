import type { GoogleItem, GoogleService } from "./eliasGoogleAccess";

// Only connection metadata crosses this boundary. Credentials stay on Madar.
export type GoogleLink =
  | { configured: boolean; connected: false }
  | { configured: true; connected: true; email: string; version: string };

export class LinkError extends Error {
  readonly status: number;
  constructor(status = 0) {
    super(status === 409
      ? "تغيّر الربط أو انتهى الإذن. راجع حالة الحساب قبل المتابعة."
      : status === 429
        ? "طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة."
        : "تعذّر التحقق من ربط Google. حاول مجددًا.");
    this.status = status;
  }
}

const base = "/api/auth/owner/google/link";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const unsafe = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
type Data = Record<string, unknown>;
function record(value: unknown): value is Data {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
async function request(path: "" | "/start" | "/list" | "/disconnect", signal: AbortSignal, body?: Data) {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json", "X-HRB-Google": "1" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "error", signal,
  });
  if (!res.ok) throw new LinkError(res.status);
  if (!/^application\/json(?:;|$)/i.test(res.headers.get("content-type") ?? "")) throw new LinkError();
  const data: unknown = await res.json();
  signal.throwIfAborted();
  if (!record(data) || data.error) throw new LinkError();
  return data;
}

export async function readLink(signal: AbortSignal): Promise<GoogleLink> {
  const { configured, connected, email, version } = await request("", signal);
  if (typeof configured === "boolean" && connected === false) return { configured, connected };
  if (configured !== true || connected !== true || typeof email !== "string" ||
      email.length > 254 || email.replace(unsafe, "") !== email ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      typeof version !== "string" || !uuid.test(version)) throw new LinkError();
  return { configured, connected, email, version };
}

export async function startLink(signal: AbortSignal) {
  const { url } = await request("/start", signal, {});
  if (typeof url !== "string") throw new LinkError();
  let target: URL;
  try { target = new URL(url); } catch { throw new LinkError(); }
  const params = target.searchParams;
  const scopes = params.get("scope")?.trim().split(/\s+/).sort();
  if (target.origin !== "https://accounts.google.com" || target.pathname !== "/o/oauth2/v2/auth" ||
      target.username || target.password || target.hash ||
      [...params.keys()].some(key => params.getAll(key).length !== 1) ||
      !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(params.get("client_id") ?? "") ||
      params.get("redirect_uri") !== "https://hrb.it.com/api/auth/callback/google" ||
      params.get("response_type") !== "code" || params.get("access_type") !== "offline" ||
      params.get("code_challenge_method") !== "S256" || !params.get("code_challenge") ||
      !params.get("state") || params.get("include_granted_scopes") !== "false" ||
      scopes?.join(" ") !== "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/gmail.readonly")
    throw new LinkError();
  return target.href;
}

export async function disconnectLink(version: string, signal: AbortSignal) {
  if (!uuid.test(version)) throw new LinkError();
  const result = await request("/disconnect", signal, { version });
  if (result.disconnected !== true) throw new LinkError();
}

function clean(value: unknown, limit: number) {
  if (typeof value !== "string") throw new LinkError();
  return value.replace(unsafe, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}
export async function listLinkedItems(service: GoogleService, query: string, version: string,
    signal: AbortSignal): Promise<GoogleItem[]> {
  if ((service !== "gmail" && service !== "drive") || !uuid.test(version)) throw new LinkError();
  const { items } = await request("/list", signal, { service, query: clean(query, 160), version });
  if (!Array.isArray(items)) throw new LinkError();
  return items.slice(0, service === "gmail" ? 5 : 8).map((item: unknown) => {
    if (!record(item) || typeof item.id !== "string" || !/^[\w-]{1,256}$/.test(item.id))
      throw new LinkError();
    const title = clean(item.title, 240);
    const detail = clean(item.detail, 490);
    const text = service === "drive" ? title + "\nhttps://drive.google.com/open?id=" + item.id
      : clean(item.text, 500);
    return { id: item.id, title, detail, text };
  });
}
