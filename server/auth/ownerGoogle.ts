import { identityClientId } from "./googleIdentity";
import { ConnectionFailure, providerGet, type OwnerProvider, type OwnerItem } from "./ownerProvider";

const scopes = {
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
};
const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
const drive = "https://www.googleapis.com/drive/v3";

const invalid = () => new ConnectionFailure("invalid");
type Row = Record<string, unknown>;
function isRow(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function clean(raw: unknown, limit: number) {
  return typeof raw === "string"
    ? raw
        .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, limit)
    : "";
}

function itemId(row: unknown): string {
  if (!isRow(row) || typeof row.id !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(row.id)) throw invalid();
  return row.id;
}

function driveItem(file: Row): OwnerItem {
  const id = itemId(file);
  const title = clean(file.name, 240) || "ملف بلا اسم";
  const detail = clean(file.mimeType, 110);
  // Build a canonical link from the validated file ID. Ignore arbitrary URLs in the response.
  const link = "https://drive.google.com/open?id=" + id;
  return { id, title, detail, text: title + "\n" + link };
}

function mailItem(id: string, message: Row): OwnerItem {
  const headers = isRow(message.payload) ? message.payload.headers : undefined;
  if (message.id !== id || !Array.isArray(headers)) throw invalid();
  const header = (name: string) => {
    const field = headers.find((h) => isRow(h) && typeof h.name === "string" && h.name.toLowerCase() === name);
    return clean(field?.value, 240);
  };
  const title = header("subject") || "رسالة بلا عنوان";
  const sender = header("from");
  const detail = [sender, header("date")].filter(Boolean).join(" · ");
  return { id, title, detail, text: sender ? title + "\nالمرسل " + sender : title };
}

export function ownerGoogle(): OwnerProvider | null {
  const clientId = identityClientId();
  const clientSecret = process.env.HRB_OWNER_GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return {
    id: "google",
    clientId,
    clientSecret,
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    redirectUri: "https://hrb.it.com/api/auth/callback/google",
    scopes: [scopes.gmail, scopes.drive],
    extraScopes: [],
    normalizeScopes(raw) {
      const result = Array.from(new Set(raw.trim().split(/\s+/)));
      if (result.some((scope) => scope !== scopes.gmail && scope !== scopes.drive)) throw invalid();
      return result;
    },
    async profile(token, scope) {
      if (!Object.values(scopes).includes(scope)) throw invalid();
      const account =
        scope === scopes.gmail
          ? await providerGet(new URL(gmail + "/profile?fields=emailAddress"), token)
          : (await providerGet(new URL(drive + "/about?fields=user(emailAddress)"), token)).user;
      const email = isRow(account) ? account.emailAddress : undefined;
      if (
        typeof email !== "string" ||
        email.length > 254 ||
        clean(email, 254) !== email ||
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
      )
        throw invalid();
      return email;
    },
    async list(token, scope, query): Promise<OwnerItem[]> {
      if (!Object.values(scopes).includes(scope)) throw invalid();
      const service = scope === scopes.gmail ? "gmail" : "drive";
      const read = (url: string): Promise<Row> => providerGet(new URL(url), token);
      const search = clean(query, 160);
      if (service === "drive") {
        let q = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";
        if (search) q += " and name contains '" + search.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
        const params = new URLSearchParams({
          pageSize: "8",
          orderBy: "modifiedTime desc",
          q,
          fields: "files(id,name,mimeType)",
        });
        const { files } = await read(drive + "/files?" + params);
        if (!Array.isArray(files) || !files.every(isRow)) throw invalid();
        return files.slice(0, 8).map(driveItem);
      }
      const params = new URLSearchParams({ maxResults: "5", fields: "messages(id),resultSizeEstimate" });
      if (search) params.set("q", search);
      const { messages, resultSizeEstimate } = await read(gmail + "/messages?" + params);
      if (!messages && resultSizeEstimate === 0) return [];
      if (!Array.isArray(messages)) throw invalid();
      return Promise.all(
        messages.slice(0, 5).map(async (row) => {
          const id = itemId(row);
          const meta = new URLSearchParams({ format: "metadata", fields: "id,payload(headers)" });
          for (const name of ["Subject", "From", "Date"]) meta.append("metadataHeaders", name);
          return mailItem(id, await read(gmail + "/messages/" + id + "?" + meta));
        }),
      );
    },
  };
}
