export type GoogleService = "gmail" | "drive";
export type GoogleItem = { id: string; title: string; detail: string; text: string };
export type GoogleGrant = {
  email: string;
  expiresAt: number;
  list: (query: string, signal: AbortSignal) => Promise<GoogleItem[]>;
  close: () => void;
};

export class GoogleAccessError extends Error {
  readonly expired: boolean;
  constructor(message: string, expired = false) {
    super(message);
    this.name = "GoogleAccessError";
    this.expired = expired;
  }
}

type TokenReply = {
  error?: string;
  access_token?: string;
  token_type?: string;
  expires_in?: number | string;
  scope?: string;
};
type OAuth = {
  initTokenClient(options: {
    client_id: string;
    scope: string;
    prompt: "select_account";
    include_granted_scopes: false;
    callback: (reply: TokenReply) => void;
    error_callback: (error: { type?: string }) => void;
  }): { requestAccessToken(): void };
  hasGrantedAllScopes?: (reply: TokenReply, scope: string) => boolean;
};

const source = "https://accounts.google.com/gsi/client";
const scopes = {
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
};
const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
const drive = "https://www.googleapis.com/drive/v3";
const unavailable = "تعذّر تحميل خدمة Google. افتح مَدار في سفاري أو كروم وأعد المحاولة.";
const cancelled = () => new GoogleAccessError("أُلغي الطلب. لم تُضف بيانات إلى المحادثة.");
const timedOut = () => new GoogleAccessError("انتهت مهلة Google. أعد الربط من جديد.", true);
const expired = () => new GoogleAccessError("انتهت صلاحية الاتصال. أعد الربط مع Google.", true);
const invalid = () => new GoogleAccessError("تعذّر التحقق من رد Google. حاول مجددًا.");

function identity(): OAuth | undefined {
  if (typeof window === "undefined") return;
  const api = (window as Window & { google?: { accounts?: { oauth2?: OAuth } } }).google?.accounts?.oauth2;
  return typeof api?.initTokenClient === "function" ? api : undefined;
}

let loading: Promise<void> | undefined;

// Loading the library never starts an authorization request. Reuse the sign-in script.
export function loadGoogleIdentity(): Promise<void> {
  if (identity()) return Promise.resolve();
  if (typeof document === "undefined") return Promise.reject(new GoogleAccessError(unavailable));
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${source}"]`);
      const tag = existing ?? document.createElement("script");
      const timer = setTimeout(failed, 15000);
      function cleanup() {
        clearTimeout(timer);
        tag.removeEventListener("load", loaded);
        tag.removeEventListener("error", failed);
      }
      function failed() {
        cleanup();
        if (!existing) tag.remove();
        reject(new GoogleAccessError(unavailable));
      }
      function loaded() {
        if (!identity()) return failed();
        cleanup();
        resolve();
      }
      tag.addEventListener("load", loaded);
      tag.addEventListener("error", failed);
      if (!existing) {
        tag.src = source;
        tag.async = true;
        tag.referrerPolicy = "no-referrer";
        document.head.appendChild(tag);
      }
    }).catch(() => {
      loading = undefined;
      throw new GoogleAccessError(unavailable);
    });
  }
  return loading;
}

function popup(api: OAuth, clientId: string, scope: string, signal: AbortSignal) {
  return new Promise<{ token: string; expiresAt: number }>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => fail(timedOut()), 120000);
    function cleanup() {
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
    function fail(error: GoogleAccessError) {
      if (done) return;
      cleanup();
      reject(error);
    }
    const abort = () => fail(cancelled());
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    try {
      api.initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        prompt: "select_account",
        callback(reply) {
          if (done) return;
          try {
            if (reply?.error === "access_denied") {
              return fail(new GoogleAccessError("لم تمنح Google إذن القراءة. يمكنك إعادة الربط متى رغبت.", true));
            }
            if (!reply || reply.error) return fail(new GoogleAccessError("تعذّر التفويض. تأكد من أن الحساب يسمح بربط مَدار."));
            if (reply.scope?.trim() !== scope || (api.hasGrantedAllScopes && !api.hasGrantedAllScopes(reply, scope))) {
              return fail(new GoogleAccessError("لم يتطابق الإذن مع الخدمة المختارة. أعد الربط.", true));
            }
            const seconds = Number(reply.expires_in);
            if (!Number.isFinite(seconds) || seconds <= 0) return fail(expired());
            if (typeof reply.access_token !== "string" || !/^[!-~]{1,8192}$/.test(reply.access_token)
              || (reply.token_type && reply.token_type.toLowerCase() !== "bearer")) return fail(invalid());
            cleanup();
            resolve({ token: reply.access_token, expiresAt: Date.now() + Math.min(3600, seconds) * 1000 });
          } catch {
            fail(invalid());
          }
        },
        error_callback(error) {
          fail(error?.type === "popup_closed" ? cancelled()
            : new GoogleAccessError("تعذّر فتح Google. اسمح بالنوافذ المنبثقة لمَدار ثم أعد المحاولة."));
        },
      }).requestAccessToken();
    } catch {
      fail(new GoogleAccessError(unavailable));
    }
  });
}

type Row = Record<string, unknown>;
function isRow(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function clean(raw: unknown, limit: number) {
  return typeof raw === "string"
    ? raw.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
      .replace(/\s+/g, " ").trim().slice(0, limit)
    : "";
}

function itemId(row: unknown): string {
  if (!isRow(row) || typeof row.id !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(row.id)) throw invalid();
  return row.id;
}

function driveItem(file: Row): GoogleItem {
  const id = itemId(file);
  const title = clean(file.name, 240) || "ملف بلا اسم";
  const detail = clean(file.mimeType, 110);
  // Build a canonical link from the validated file ID. Ignore arbitrary URLs in the response.
  const link = "https://drive.google.com/open?id=" + id;
  return { id, title, detail, text: title + "\n" + link };
}

function mailItem(id: string, message: Row): GoogleItem {
  const headers = isRow(message.payload) ? message.payload.headers : undefined;
  if (message.id !== id || !Array.isArray(headers)) throw invalid();
  const header = (name: string) => {
    const field = headers.find(h => isRow(h) && typeof h.name === "string" && h.name.toLowerCase() === name);
    return clean(field?.value, 240);
  };
  const title = header("subject") || "رسالة بلا عنوان";
  const sender = header("from");
  const detail = [sender, header("date")].filter(Boolean).join(" · ");
  return { id, title, detail, text: sender ? title + "\nالمرسل " + sender : title };
}

// Keep both the token and its consumers inside this closure. Closing is local:
// Google's revoke() cancels every grant for the app, including other services.
export async function connectGoogle(
  service: GoogleService, clientId: string, signal: AbortSignal,
): Promise<GoogleGrant> {
  const api = identity();
  if (!api) throw new GoogleAccessError(unavailable);
  if ((service !== "gmail" && service !== "drive") || !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new GoogleAccessError("إعداد ربط Google غير مكتمل في مَدار.");
  }
  // Must run synchronously with the click, before any asynchronous work on iOS.
  const session = await popup(api, clientId, scopes[service], signal);
  const lifetime = new AbortController();
  const expiryTimer = setTimeout(close, Math.max(0, session.expiresAt - Date.now()));
  function close() {
    clearTimeout(expiryTimer);
    session.token = "";
    lifetime.abort();
  }

  async function read(url: string, request: AbortSignal): Promise<Row> {
    if (request.aborted) throw cancelled();
    if (!session.token || Date.now() >= session.expiresAt) { close(); throw expired(); }
    const controller = new AbortController();
    const stop = () => controller.abort();
    request.addEventListener("abort", stop, { once: true });
    lifetime.signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(stop, 15000);
    try {
      const response = await fetch(url, {
        method: "GET", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
        redirect: "error", signal: controller.signal,
        headers: { Authorization: "Bearer " + session.token, Accept: "application/json" },
      });
      if (response.status === 401) throw expired();
      if (response.status === 403) {
        throw new GoogleAccessError("تعذّر الوصول للخدمة. قد يلزم تفعيلها في مَدار أو موافقة مسؤول حساب Google.", true);
      }
      if (response.status === 429) throw new GoogleAccessError("طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة.");
      if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) throw invalid();
      const body: unknown = await response.json();
      if (controller.signal.aborted || Date.now() >= session.expiresAt) throw timedOut();
      if (!isRow(body) || body.error) throw invalid();
      return body;
    } catch (error) {
      if (request.aborted) throw cancelled();
      if (lifetime.signal.aborted) throw expired();
      const failure = controller.signal.aborted ? timedOut() : error instanceof GoogleAccessError
        ? error : new GoogleAccessError("تعذّر الاتصال بخدمة Google. تحقّق من الشبكة ثم أعد المحاولة.");
      if (failure.expired) close();
      throw failure;
    } finally {
      clearTimeout(timer);
      request.removeEventListener("abort", stop);
      lifetime.signal.removeEventListener("abort", stop);
    }
  }

  async function list(query: string, request: AbortSignal): Promise<GoogleItem[]> {
    const search = clean(query, 160);
    if (service === "drive") {
      let q = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";
      if (search) q += " and name contains '" + search.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
      const params = new URLSearchParams({ pageSize: "8", orderBy: "modifiedTime desc", q,
        fields: "files(id,name,mimeType)" });
      const { files } = await read(drive + "/files?" + params, request);
      if (!Array.isArray(files) || !files.every(isRow)) throw invalid();
      return files.slice(0, 8).map(driveItem);
    }
    const params = new URLSearchParams({ maxResults: "5", fields: "messages(id),resultSizeEstimate" });
    if (search) params.set("q", search);
    const { messages, resultSizeEstimate } = await read(gmail + "/messages?" + params, request);
    if (!messages && resultSizeEstimate === 0) return [];
    if (!Array.isArray(messages)) throw invalid();
    return Promise.all(messages.slice(0, 5).map(async row => {
      const id = itemId(row);
      const meta = new URLSearchParams({ format: "metadata", fields: "id,payload(headers)" });
      for (const name of ["Subject", "From", "Date"]) meta.append("metadataHeaders", name);
      return mailItem(id, await read(gmail + "/messages/" + id + "?" + meta, request));
    }));
  }

  try {
    const account = service === "gmail"
      ? await read(gmail + "/profile?fields=emailAddress", signal)
      : (await read(drive + "/about?fields=user(emailAddress)", signal)).user;
    const email = isRow(account) ? account.emailAddress : undefined;
    if (typeof email !== "string" || email.length > 254 || clean(email, 254) !== email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw invalid();
    }
    if (signal.aborted) throw cancelled();
    return { email, expiresAt: session.expiresAt, list, close };
  } catch (error) {
    close();
    throw error;
  }
}
