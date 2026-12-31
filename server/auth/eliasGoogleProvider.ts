// External I/O is limited to token exchange and the two read-only services.
// No user-supplied host, generic proxy, attachments or message bodies.
import { createHash } from "node:crypto";

const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
const drive = "https://www.googleapis.com/drive/v3";
const tokenUrl = "https://oauth2.googleapis.com/token";
const callback = "https://hrb.it.com/api/auth/callback/google";
const scopes = ["gmail.readonly", "drive.readonly"].map((s) => "https://www.googleapis.com/auth/" + s);

export type GoogleClient = { id: string; secret: string };
export class GrantProblem extends Error {}
type Data = Record<string, unknown>;
function row(value: unknown): Data {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("BAD_FORMAT");
  return value as Data;
}
function safeText(value: unknown, limit: number) {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, limit)
    : "";
}
function idOf(item: Data) {
  if (typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(item.id)) throw new Error("BAD_ID");
  return item.id;
}
function valid(value: unknown): value is string {
  return typeof value === "string" && /^[!-~]{1,8192}$/.test(value);
}
export function authorizationUrl(clientId: string, state: string, verifier: string) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: "code",
    access_type: "offline",
    include_granted_scopes: "false",
    prompt: "consent select_account",
    scope: scopes.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params;
}

export async function exchange(
  client: GoogleClient,
  input: { code: string; verifier: string } | { refresh: string },
) {
  const first = "code" in input;
  const params = new URLSearchParams({ client_id: client.id, client_secret: client.secret });
  if (first) {
    params.set("grant_type", "authorization_code");
    params.set("code", input.code);
    params.set("code_verifier", input.verifier);
    params.set("redirect_uri", callback);
  } else {
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", input.refresh);
  }
  const r = await fetch(tokenUrl, {
    method: "POST",
    body: params,
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  const result = row(await r.json());
  if (!r.ok || result.error) {
    if (result.error === "invalid_grant") throw new GrantProblem("expired");
    throw new Error("EXCHANGE_FAILED");
  }
  // An omitted scope on refresh inherits the original grant (RFC 6749).
  if (first || result.scope !== undefined) {
    const set = new Set(typeof result.scope === "string" ? result.scope.trim().split(/\s+/) : []);
    if (set.size !== scopes.length || scopes.some((s) => !set.has(s))) throw new GrantProblem("partial");
  }
  if (
    !valid(result.access_token) ||
    String(result.token_type).toLowerCase() !== "bearer" ||
    !Number.isFinite(result.expires_in) ||
    Number(result.expires_in) <= 0
  )
    throw new Error("BAD_TOKEN");
  const refresh = result.refresh_token === undefined && !first ? input.refresh : result.refresh_token;
  if (!valid(refresh)) throw new GrantProblem("missing");
  return { access: result.access_token, refresh };
}

async function get(url: string, access: string) {
  const r = await fetch(url, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { Accept: "application/json", Authorization: "Bearer " + access },
  });
  if (r.status === 401) throw new GrantProblem("expired");
  if (!r.ok) throw new Error("GOOGLE_UNAVAILABLE");
  const data = row(await r.json());
  if (data.error) throw new Error("REJECTED");
  return data;
}
export async function pairedAccount(access: string) {
  const [profile, about] = await Promise.all([
    get(gmail + "/profile?fields=emailAddress", access),
    get(drive + "/about?fields=user(emailAddress)", access),
  ]);
  const email = profile.emailAddress;
  const driveEmail = row(about.user).emailAddress;
  if (
    typeof email !== "string" ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
    safeText(email, 254) !== email ||
    typeof driveEmail !== "string" ||
    email.toLowerCase() !== driveEmail.toLowerCase()
  )
    throw new GrantProblem("partial");
  return email;
}

export async function listGoogle(access: string, service: "gmail" | "drive", query: string) {
  const search = safeText(query, 160);
  if (service === "drive") {
    let q = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";
    if (search) q += " and name contains '" + search.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
    const params = new URLSearchParams({
      pageSize: "8",
      orderBy: "modifiedTime desc",
      q,
      fields: "files(id,name,mimeType)",
    });
    const { files } = await get(drive + "/files?" + params, access);
    if (!Array.isArray(files)) throw new Error("BAD_FILES");
    return files.slice(0, 8).map((value) => {
      const file = row(value);
      const id = idOf(file);
      const title = safeText(file.name, 240) || "ملف بلا اسم";
      return {
        id,
        title,
        detail: safeText(file.mimeType, 110),
        text: title + "\nhttps://drive.google.com/open?id=" + id,
      };
    });
  }
  if (service !== "gmail") throw new Error("BAD_SERVICE");
  const params = new URLSearchParams({ maxResults: "5", fields: "messages(id),resultSizeEstimate" });
  if (search) params.set("q", search);
  const { messages, resultSizeEstimate } = await get(gmail + "/messages?" + params, access);
  if (messages === undefined && resultSizeEstimate === 0) return [];
  if (!Array.isArray(messages)) throw new Error("BAD_MESSAGES");
  return Promise.all(
    messages.slice(0, 5).map(async (value) => {
      const id = idOf(row(value));
      const meta = new URLSearchParams({ format: "metadata", fields: "id,payload(headers)" });
      for (const header of ["Subject", "From", "Date"]) meta.append("metadataHeaders", header);
      const msg = await get(gmail + "/messages/" + id + "?" + meta, access);
      const { headers } = row(msg.payload);
      if (msg.id !== id || !Array.isArray(headers)) throw new Error("BAD_METADATA");
      const header = (name: string) =>
        safeText(
          headers.find((h) => typeof h?.name === "string" && h.name.toLowerCase() === name)?.value,
          240,
        );
      const title = header("subject") || "رسالة بلا عنوان";
      const from = header("from");
      return {
        id,
        title,
        detail: [from, header("date")].filter(Boolean).join(" · "),
        text: from ? title + "\nالمرسل " + from : title,
      };
    }),
  );
}
