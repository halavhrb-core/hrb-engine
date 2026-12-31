import { test, before, beforeEach, after } from "node:test";
import { registerHooks } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const origin = "https://hrb.it.com";
const endpoint = "/api/auth/owner/connections/";
const callbacks = { google: "/api/auth/callback/google", microsoft: "/api/auth/microsoft/callback" };
const mail = "https://www.googleapis.com/auth/gmail.readonly";
const files = "https://www.googleapis.com/auth/drive.readonly";
const client = "9876-test.apps.googleusercontent.com";
const email = "test@example.invalid";
const code = "synthetic-authorization-code";
const token = { access_token: "synthetic-access", refresh_token: "synthetic-refresh", token_type: "Bearer",
  expires_in: 3600, scope: mail + " " + files };
const secret = "synthetic-client-secret";
const hidden = /synthetic-|hidden-body|private-message|private-attachment|error_description|refresh_token|access_token|code_verifier/;
const originalFetch = globalThis.fetch;
const handlers = new Map(), stores = new Map(), calls = [];
let ready, actor, respond, identity;

const audits = [];
export const COOKIE_NAME = "owner_session";
export const recordAuditEvent = async event => audits.push(event);
export const businessOwner = async () => actor;
export const identityClientId = () => identity;
export const ownerConnectionStoreReady = () => ready;
export const ownerMicrosoft = async () => ({
  id: "microsoft", clientId: "test-ms", clientSecret: secret,
  authorizationEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
  tokenEndpoint: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
  redirectUri: origin + callbacks.microsoft, scopes: ["Mail.ReadBasic", "Files.Read"],
  extraScopes: ["User.Read", "offline_access"],
  normalizeScopes: raw => raw.split(" "), profile: async () => email, list: async () => [],
});

// Only substitute the account check, database and provider configuration.
// Exercise the same handlers, flow, Google adapter and HTTP helpers used in production.
export function ownerConnectionStore(id, clientId, provider) {
  const key = JSON.stringify([id, clientId, provider]);
  if (!stores.has(key)) {
    const row = { grant: null, pending: null };
    stores.set(key, {
      row, read: async () => structuredClone(row.grant),
      async issueState(state, value, binding) {
        if ((row.grant?.bindingVersion ?? null) !== binding) return false;
        row.pending = { state, value };
        return true;
      },
      async consumeState(state, claim) {
        if (row.pending?.state !== state || row.pending.claim) return null;
        const { value } = row.pending;
        row.pending = { state, claim };
        return value;
      },
      async complete(grant, binding, claim) {
        if (row.pending?.claim !== claim || (row.grant?.bindingVersion ?? null) !== binding) return false;
        row.grant = { ...structuredClone(grant), version: randomUUID(), bindingVersion: randomUUID() };
        row.pending = null;
        return true;
      },
      async save(grant, expected) {
        if ((row.grant?.version ?? null) !== expected) return false;
        row.grant = { ...structuredClone(grant), version: randomUUID(), bindingVersion: row.grant.bindingVersion };
        return true;
      },
      async remove(version) {
        if (row.grant?.bindingVersion !== version) return false;
        row.grant = row.pending = null;
        return true;
      },
    });
  }
  return stores.get(key);
}
const current = () => ownerConnectionStore(actor.id, client, "google").row;
before(async () => {
  const folder = new URL("../../server/auth/", import.meta.url).href;
  const hook = registerHooks({
    resolve(name, context, next) {
      if (context.parentURL?.startsWith(folder) && name === "@shared/const")
        return { shortCircuit: true, url: import.meta.url };
      if (context.parentURL?.startsWith(folder) && name.startsWith("./")) {
        if (["./businessOwner", "./auditRecorder", "./ownerConnectionStore", "./googleIdentity", "./ownerMicrosoft"].includes(name))
          return { shortCircuit: true, url: import.meta.url };
        return next(name + ".ts", context);
      }
      return next(name, context);
    },
  });
  try {
    const { registerOwnerConnections } = await import(folder + "ownerConnections.ts");
    registerOwnerConnections({
      get: (path, fn) => handlers.set(path, fn),
      post: (path, fn) => handlers.set(path, fn),
    });
  } finally { hook.deregister(); }
});
beforeEach(() => {
  calls.length = 0;
  audits.length = 0;
  process.env.HRB_APP_SCOPE = "business";
  stores.clear();
  ready = true;
  actor = { id: 21 };
  identity = client;
  process.env.HRB_OWNER_GOOGLE_CLIENT_SECRET = secret;
  respond = () => undefined;
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    calls.push({ url, ...options });
    const answer = await respond(url, options);
    if (answer !== undefined) return answer;
    if (url.pathname.endsWith("/token")) return Response.json(token);
    if (url.pathname.endsWith("/profile")) return Response.json({ emailAddress: email });
    if (url.pathname.endsWith("/about")) return Response.json({ user: { emailAddress: email } });
    return new Response("synthetic-secret-provider-error", { status: 500 });
  };
});
after(() => { globalThis.fetch = originalFetch; });

async function request(path, { body, query = {}, headers = {}, cookies = {}, json = true, secure = true } = {}) {
  const values = { origin, host: "hrb.it.com", "sec-fetch-site": "same-origin", "x-hrb-owner": "1", ...headers };
  const req = { body, cookies: { [COOKIE_NAME]: "owner-browser", ...cookies }, query, secure, get: k => values[k], is: () => json };
  const out = { status: 200, headers: {}, next: 0 };
  const res = {
    set(k, v) { out.headers[k.toLowerCase()] = v; return this; },
    status(n) { out.status = n; return this; },
    cookie(name, value, options) { out.cookie = { name, value, options }; return this; },
    clearCookie(name) { out.cleared = name; return this; },
    json(data) { out.body = data; },
    redirect(n, url) { out.status = n; out.location = url; },
  };
  await handlers.get(path)(req, res, () => { out.next++; });
  if (!out.next) {
    assert.match(out.headers["cache-control"], /no-store/);
    assert.equal(out.headers["referrer-policy"], "no-referrer");
    assert.doesNotMatch(JSON.stringify(out), hidden);
  }
  return out;
}
const post = (body, options = {}, provider = "google") => request(endpoint + provider, { body, ...options });
const status = async (provider = "google") => (await post({ action: "status" }, {}, provider)).body;
const list = (service, query = "", version = current().grant?.bindingVersion ?? randomUUID()) =>
  post({ action: "list", service, query, version });
const unlink = (version = current().grant.bindingVersion) => post({ action: "disconnect", version });
async function connect(services = ["mail", "files"], provider = "google") {
  const response = await post({ action: "connect", services }, {}, provider);
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(response.body), ["url"]);
  const url = new URL(response.body.url);
  const state = url.searchParams.get("state");
  const { name, value, options } = response.cookie;
  assert.equal(name, "__Host-hrb-owner-" + provider);
  assert.deepEqual(options, { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 600000 });
  const [expected, verifier] = value.split(".");
  assert.equal(state, expected);
  assert.match(state, /^elias1_[\w-]{43}$/);
  assert.ok(!url.href.includes(verifier));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.equal(url.searchParams.get("redirect_uri"), origin + callbacks[provider]);
  return { url, state, verifier, provider, cookies: { [name]: value } };
}
async function callback(attempt, result, overrides = {}) {
  const { provider, state, cookies } = attempt;
  const response = await request(callbacks[provider], { cookies, query: { state, code }, ...overrides });
  assert.equal(response.status, 303);
  assert.equal(response.next, 0);
  assert.equal(response.location, "/admin/agent-console?connect=google&provider=" + provider + "&result=" + result);
  return response;
}
async function linked() { await callback(await connect(), "linked"); }

test("ordinary login and signup callbacks pass through without owner checks, redirects or cookie changes", async () => {
  const entry = readFileSync(new URL("../../server/_core/index.ts", import.meta.url), "utf8");
  assert.match(entry, /cookieParser\(\)[\s\S]*registerOwnerConnections\(app\)[\s\S]*registerGoogleSignupRoutes\(app\)[\s\S]*registerMicrosoftOAuthRoutes\(app\)/);
  actor = null;
  for (const path of Object.values(callbacks)) for (const state of [undefined, "ordinary-login", "signup-123"]) {
    assert.deepEqual(await request(path, { query: { state, code } }), { status: 200, headers: {}, next: 1 });
  }
  assert.equal(stores.size + calls.length, 0);
});

test("cross-site, missing proof-of-intent, invalid request and signed-out owner fail before storage or API access", async () => {
  for (const options of [{ headers: { origin: "https://invalid.example" } }, { headers: { "x-hrb-owner": undefined } },
    { headers: { "sec-fetch-site": "cross-site" } }, { json: false }, { query: { owner: "21" } }]) {
    assert.equal((await post({ action: "status" }, options)).status, 403);
  }
  actor = null;
  for (const action of ["connect", "list", "status", "disconnect"])
    assert.equal((await post({ action })).status, 403);
  assert.equal(stores.size + calls.length, 0);
});

test("an unconfigured store or OAuth client never opens a consent flow", async () => {
  for (const missing of ["store", "client", "secret"]) {
    ready = missing !== "store";
    identity = missing === "client" ? "" : client;
    process.env.HRB_OWNER_GOOGLE_CLIENT_SECRET = missing === "secret" ? "" : secret;
    const res = await post({ action: "connect", services: ["mail"] });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, { error: "unavailable" });
    assert.equal(res.cookie, undefined);
  }
  assert.equal(stores.size + calls.length, 0);
});

test("rejects malformed, arbitrary, duplicate or write scopes and foreign owner/account inputs", async () => {
  for (const services of [[], ["mail", "mail"], ["send"], ["delete"], ["files", "other"], "mail"]) {
    assert.equal((await post({ action: "connect", services })).status, 400);
  }
  for (const input of [{ action: "status", owner: 22 }, { action: "connect", services: ["mail"], redirect: "https://evil.invalid" },
    { action: "list", service: "mail", version: randomUUID(), query: "x".repeat(161) }, { action: "remove" }])
    assert.equal((await post(input)).status, 400);
  assert.equal(calls.length, 0);
  assert.equal(current().pending, null);
});

test("one PKCE consent for both read-only services restores verified status in a new browser and isolates users", async () => {
  const attempt = await connect();
  const { url, verifier } = attempt;
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const query = url.searchParams;
  assert.equal(query.get("client_id"), client);
  assert.equal(query.get("access_type"), "offline");
  assert.equal(query.get("include_granted_scopes"), "false");
  assert.equal(query.get("scope"), mail + " " + files);
  assert.equal(query.get("hl"), "ar");
  assert.equal(calls.length, 0);
  assert.equal((await callback(attempt, "linked")).cleared, "__Host-hrb-owner-google");
  assert.equal(calls.length, 3);
  const first = calls[0];
  assert.equal(first.url.href, "https://oauth2.googleapis.com/token");
  assert.equal(first.method, "POST");
  assert.equal(first.body.get("code_verifier"), verifier);
  assert.equal(first.body.get("client_secret"), secret);
  assert.equal(first.body.get("code"), code);
  assert.equal(first.body.get("grant_type"), "authorization_code");
  assert.equal(calls[1].url.href, "https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress");
  assert.equal(calls[2].url.searchParams.get("fields"), "user(emailAddress)");
  assert.deepEqual(await status(), { state: "connected", email, version: current().grant.bindingVersion, services: ["mail", "files"] });
  assert.ok(calls.every(c => c.redirect === "error" && c.cache === "no-store"));
  assert.ok(calls.slice(1).every(c => c.method === "GET" && c.credentials === "omit"
    && c.headers.Authorization === "Bearer " + token.access_token && !hidden.test(c.url.href)));
  actor = { id: 22 };
  assert.deepEqual(await status(), { state: "disconnected" });
  actor = { id: 21 };
  await callback(attempt, "changed");
  assert.equal(calls.filter(c => c.method === "POST").length, 1);
});

test("owner, cookie, state and verifier must match the pending, single-use transaction", async () => {
  const a = await connect();
  actor = null;
  await callback(a, "login");
  actor = { id: 22 };
  await callback(a, "changed");
  actor = { id: 21 };
  await callback(a, "changed", { cookies: {} });
  await callback(a, "changed", { query: { state: a.state + "_", code } });
  await callback(a, "invalid", { cookies: { "__Host-hrb-owner-google": a.state + "." + "a".repeat(43) } });
  await callback(a, "changed");
  assert.equal(calls.length, 0);
  assert.equal(current().grant, null);
});

test("cancellation, unsupported scopes, incomplete tokens and failed identity checks never create a grant", async () => {
  const a = await connect();
  await callback(a, "cancelled", { query: { state: a.state, error: "access_denied", error_description: secret } });
  assert.equal(calls.length, 0);
  for (const candidate of [{ ...token, scope: mail + " https://www.googleapis.com/auth/gmail.send" },
    { ...token, scope: files }, { ...token, refresh_token: undefined, scope: mail },
    { ...token, expires_in: 0, scope: mail }, { ...token, token_type: "invalid", scope: mail }]) {
    respond = () => Response.json(candidate);
    await callback(await connect(["mail"]), "invalid");
    assert.equal(current().grant, null);
  }
  assert.ok(calls.every(c => c.method === "POST"));
  respond = url => url.pathname.endsWith("/about") ? Response.json({ user: { emailAddress: "different@example.invalid" } }) : undefined;
  await callback(await connect(), "changed");
  assert.equal(current().grant, null);
  respond = url => url.pathname.endsWith("/profile") ? new Response(secret, { status: 403 }) : undefined;
  await callback(await connect(), "blocked");
  assert.equal(current().grant, null);
});

test("partial consent only connects the service actually granted; extending it preserves the account", async () => {
  respond = url => url.pathname.endsWith("/token") ? Response.json({ ...token, scope: mail }) : undefined;
  await callback(await connect(), "partial");
  assert.deepEqual(await status(), { state: "connected", email, version: current().grant.bindingVersion, services: ["mail"] });
  assert.equal((await list("files")).body.error, "expired");
  assert.ok(!calls.some(c => c.url.pathname.startsWith("/drive")));
  assert.equal((await post({ action: "connect", services: ["files"] })).status, 409);
  const attempt = await connect();
  assert.equal(attempt.url.searchParams.get("login_hint"), email);
  respond = url => url.pathname.endsWith("/token") ? Response.json({ ...token, scope: files }) : undefined;
  await callback(attempt, "cancelled");
  assert.deepEqual(current().grant.scopes, [mail]);
  respond = () => undefined;
  await linked();
  assert.deepEqual(current().grant.scopes, [mail, files]);
});

test("Gmail and Drive list only on demand and sanitize the limited metadata sent to the browser", async () => {
  await linked();
  const messages = Array.from({ length: 10 }, (_, n) => ({ id: "m" + n }));
  respond = url => {
    if (url.pathname.endsWith("/files")) return Response.json({ files: messages.map(({ id }) =>
      ({ id, name: "ملف\n\u202e اختبار", mimeType: "text/plain", webViewLink: "https://evil.invalid/private-attachment" })) });
    if (url.pathname.endsWith("/messages")) return Response.json({ messages });
    if (url.pathname.includes("/messages/")) return Response.json({
      id: url.pathname.split("/").at(-1), snippet: "private-message",
      payload: { body: { data: "hidden-body" }, headers: [
        { name: "Subject", value: "العنوان" }, { name: "From", value: "مرسل" },
        { name: "Date", value: "اليوم" }, { name: "Cc", value: "private-message" },
      ] },
    });
  };
  const result = await list("mail", "عرض & بحث");
  assert.equal(result.body.items.length, 5);
  assert.deepEqual(result.body.items[0], { id: "m0", title: "العنوان", detail: "مرسل · اليوم", text: "العنوان\nالمرسل مرسل" });
  assert.equal(calls[3].url.searchParams.get("q"), "عرض & بحث");
  assert.equal(calls[3].url.searchParams.get("maxResults"), "5");
  for (const { url } of calls.slice(4)) {
    assert.equal(url.searchParams.get("format"), "metadata");
    assert.deepEqual(url.searchParams.getAll("metadataHeaders"), ["Subject", "From", "Date"]);
  }
  const drive = await list("files", "O'Neil");
  assert.equal(drive.body.items.length, 8);
  assert.equal(drive.body.items[0].text, "ملف اختبار\nhttps://drive.google.com/open?id=m0");
  assert.equal(calls.at(-1).url.searchParams.get("pageSize"), "8");
  assert.ok(calls.at(-1).url.searchParams.get("q").endsWith("name contains 'O\\'Neil'"));
  assert.ok(calls.slice(1).every(c => c.method === "GET"));
  respond = () => Response.json({ files: [{ id: "../unsafe" }] });
  assert.deepEqual((await list("files")).body, { error: "invalid" });
});

test("expired access renews silently, retains unrotated refresh token and rejects changed identity or scopes", async () => {
  await linked();
  const row = current();
  row.grant.expiresAt = Date.now() - 1000;
  const prior = row.grant.version;
  respond = url => url.pathname.endsWith("/token")
    ? Response.json({ ...token, access_token: "synthetic-second", scope: undefined, refresh_token: undefined }) : undefined;
  assert.equal((await status()).state, "connected");
  assert.equal(calls[3].body.get("grant_type"), "refresh_token");
  assert.equal(calls[3].body.get("refresh_token"), token.refresh_token);
  assert.ok(!calls[3].body.has("code"));
  assert.equal(calls[4].headers.Authorization, "Bearer synthetic-second");
  assert.equal(row.grant.refreshToken, token.refresh_token);
  assert.notEqual(row.grant.version, prior);
  row.grant.expiresAt = 1;
  const expected = row.grant.version;
  respond = url => url.pathname.endsWith("/token") ? Response.json({ ...token, scope: mail }) : undefined;
  assert.notEqual((await status()).state, "connected");
  assert.equal(row.grant.version, expected);
  respond = url => url.pathname.endsWith("/profile") ? Response.json({ emailAddress: "wrong@example.invalid" }) : undefined;
  assert.notEqual((await status()).state, "connected");
  assert.equal(row.grant.version, expected);
});

test("unauthorized API read refreshes once, rotates tokens and retries once, without another consent URL", async () => {
  await linked();
  let attempts = 0;
  respond = url => {
    if (url.pathname.endsWith("/files")) return ++attempts === 1
      ? new Response(secret, { status: 401 }) : Response.json({ files: [] });
    if (url.pathname.endsWith("/token")) return Response.json({ ...token, access_token: "synthetic-next", refresh_token: "synthetic-rotated" });
  };
  assert.deepEqual((await list("files")).body, { items: [] });
  assert.equal(attempts, 2);
  assert.equal(calls.filter(c => c.body?.get("grant_type") === "refresh_token").length, 1);
  assert.equal(calls.at(-1).headers.Authorization, "Bearer synthetic-next");
  assert.equal(current().grant.refreshToken, "synthetic-rotated");
});

test("revoked grants require fresh consent while service outages and blocked access never claim success", async () => {
  await linked();
  for (const [statusCode, state] of [[403, "blocked"], [503, "temporary"], [429, "temporary"]]) {
    respond = () => new Response(secret, { status: statusCode });
    assert.equal((await status()).state, state);
  }
  current().grant.expiresAt = 1;
  respond = () => Response.json({ error: "invalid_grant", error_description: secret }, { status: 400 });
  assert.equal((await status()).state, "expired");
  assert.equal((await list("mail")).body.error, "expired");
  assert.ok(!calls.some(c => c.url.pathname.endsWith("/messages")));
  respond = () => undefined;
  await linked();
  assert.equal((await status()).state, "connected");
});

test("disconnect clears pending consent and blocks old callbacks, new reads and stale in-flight refreshes", async () => {
  await linked();
  const attempt = await connect();
  const removed = await unlink();
  assert.equal(removed.cleared, "__Host-hrb-owner-google");
  assert.deepEqual(removed.body, { state: "disconnected" });
  await callback(attempt, "changed");
  const count = calls.length;
  assert.deepEqual(await status(), { state: "disconnected" });
  assert.deepEqual((await list("files")).body, { error: "expired" });
  assert.equal(calls.length, count);
  await linked();
  current().grant.expiresAt = 1;
  respond = async url => {
    if (url.pathname.endsWith("/token")) {
      await unlink();
      return Response.json(token);
    }
  };
  assert.notEqual((await status()).state, "connected");
  assert.equal(current().grant, null);
});

test("provider cookie, token exchange and disconnect stay separate across Google and Microsoft", async () => {
  await linked();
  const microsoft = await connect(["mail"], "microsoft");
  assert.equal(microsoft.url.searchParams.get("scope"), "Mail.ReadBasic User.Read offline_access");
  assert.equal(microsoft.url.searchParams.get("ui_locales"), "ar");
  const google = await connect();
  await callback(microsoft, "changed", { cookies: google.cookies });
  respond = url => url.hostname === "login.microsoftonline.com" ? Response.json({ ...token, scope: "Mail.ReadBasic" }) : undefined;
  assert.equal((await callback(microsoft, "linked")).cleared, "__Host-hrb-owner-microsoft");
  assert.equal(calls.at(-1).body.get("scope"), "Mail.ReadBasic User.Read offline_access");
  const ms = await status("microsoft");
  assert.deepEqual(ms, { state: "connected", email, services: ["mail"], version: ms.version });
  assert.notEqual(ms.version, current().grant.bindingVersion);
  await post({ action: "disconnect", version: ms.version }, {}, "microsoft");
  assert.equal((await status("microsoft")).state, "disconnected");
  assert.equal((await status()).state, "connected");
});

test("owner routes require the business host, HTTPS and a browser session, even for an authenticated owner", async () => {
  const requestBody = { action: "connect", services: ["mail"] };
  for (const options of [{ secure: false }, { headers: { host: "different.example" } },
    { headers: { authorization: "Bearer synthetic-token" } }, { cookies: { [COOKIE_NAME]: "" } }]) {
    const res = await post(requestBody, options);
    assert.equal(res.status, 403);
    assert.equal(res.cookie, undefined);
  }
  process.env.HRB_APP_SCOPE = "office";
  assert.equal((await post(requestBody)).status, 403);
  assert.equal(stores.size + calls.length + audits.length, 0);
  process.env.HRB_APP_SCOPE = "business";
  assert.equal((await post({ action: "status" }, { secure: false, headers: { "x-forwarded-proto": "https" } })).status, 200);
});

test("owner callback requires the initiating browser session and cannot fall through as ordinary login", async () => {
  const a = await connect();
  await callback(a, "changed", { query: { state: ["ordinary-login", a.state], code } });
  await callback(a, "login", { headers: { authorization: "Bearer synthetic-token" } });
  await callback(a, "login", { headers: { host: "other.example" } });
  await callback(a, "login", { cookies: { ...a.cookies, [COOKIE_NAME]: "" } });
  await callback(a, "changed", { cookies: { ...a.cookies, [COOKIE_NAME]: "new-browser" } });
  await callback(a, "changed");
  assert.equal(calls.length, 0);
  assert.equal(current().grant, null);
});

test("only the current consent can read or disconnect and its version survives a silent refresh", async () => {
  await linked();
  const old = await status();
  assert.match(old.version, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
  assert.notEqual(old.version, current().grant.version);
  current().grant.expiresAt = 1;
  assert.equal((await status()).version, old.version);
  await linked();
  const fresh = await status();
  assert.notEqual(fresh.version, old.version);
  const pending = await connect();
  const count = calls.length;
  for (const version of [undefined, 23, "", {}, "invalid"]) {
    assert.equal((await post({ action: "disconnect", version })).status, 400);
    assert.equal((await post({ action: "list", service: "mail", query: "", version })).status, 400);
  }
  for (const r of [await unlink(old.version), await list("mail", "", old.version)]) {
    assert.equal(r.status, 409);
    assert.deepEqual(r.body, { error: "changed" });
    assert.equal(r.cleared, undefined);
  }
  assert.equal(calls.length, count);
  assert.equal(current().grant.bindingVersion, fresh.version);
  assert.equal(current().pending.state, pending.state);
  await callback(pending, "linked");
});

test("consent in flight cannot override a newer attempt or restore a disconnected account", async () => {
  const first = await connect();
  let next;
  respond = async url => {
    if (url.pathname.endsWith("/token")) next = await connect();
  };
  await callback(first, "changed");
  assert.equal(current().grant, null);
  assert.equal(current().pending.state, next.state);
  respond = () => undefined;
  await callback(next, "linked");
  const reconnect = await connect();
  respond = async url => {
    if (url.pathname.endsWith("/token")) assert.equal((await unlink()).status, 200);
  };
  await callback(reconnect, "changed");
  assert.equal(current().grant, null);
  assert.equal(current().pending, null);
});

test("a list already in flight drops the result if the owner switches consent", async () => {
  await linked();
  respond = async url => {
    if (url.pathname.endsWith("/files")) {
      await linked();
      return Response.json({ files: [{ id: "private-attachment", name: "private-message" }] });
    }
  };
  assert.deepEqual((await list("files")).body, { error: "changed" });
});

test("metadata audit contains only controlled actions and outcomes without query, identity or credential data", async () => {
  await linked();
  const { version } = await status();
  respond = () => Response.json({ files: [] });
  await list("files", "private-message");
  await list("files", "other-search", randomUUID());
  await unlink();
  assert.deepEqual(audits.map(e => [e.action, e.auditStatus, e.metadata]), [
    ["elias_google_connect", "success", { outcome: "linked" }],
    ["elias_google_list", "success", { outcome: "files" }],
    ["elias_google_list", "failure", { outcome: "changed" }],
    ["elias_google_disconnect", "success", { outcome: "local" }],
  ]);
  assert.equal(new Set(audits.map(e => e.correlationId)).size, audits.length);
  for (const e of audits) {
    assert.equal(e.tenantId, "platform");
    assert.equal(e.userId, actor.id);
    assert.equal(e.entityType, "owner_google_link");
  }
  assert.doesNotMatch(JSON.stringify(audits), hidden);
  for (const s of [email, "owner-browser", "other-search", version]) assert.ok(!JSON.stringify(audits).includes(s));
});

test("a late invalid_grant cannot flag a concurrently renewed Google account as expired", async () => {
  await linked();
  const row = current();
  row.grant.expiresAt = 1;
  const binding = row.grant.bindingVersion;
  let first = true;
  respond = async url => {
    if (!url.pathname.endsWith("/token")) return;
    if (!first) return Response.json({ ...token, refresh_token: "synthetic-rotated" });
    first = false;
    assert.equal((await status()).state, "connected");
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  };
  const reply = await list("mail");
  assert.deepEqual(reply.body, { error: "changed" });
  assert.equal(row.grant.bindingVersion, binding);
  assert.equal(row.grant.refreshToken, "synthetic-rotated");
  assert.equal((await status()).state, "connected");
  assert.equal(calls.filter(c => c.body?.get("grant_type") === "refresh_token").length, 2);
});

test("the Snap action requires configuration and a verified owner, then links only the confirmed profile", async t => {
  const name = "snapchat", path = "/api/auth/owner/snapchat/callback";
  const send = (body, options) => post(body, options, name);
  const keys = ["HRB_OWNER_SNAP_CLIENT_ID", "HRB_OWNER_SNAP_CLIENT_SECRET"];
  for (const k of keys) {
    const original = process.env[k];
    t.after(() => original === undefined ? delete process.env[k] : process.env[k] = original);
    delete process.env[k];
  }
  assert.deepEqual(await status(name), { error: "unavailable" });
  assert.equal((await send({ action: "connect" })).cookie, undefined);
  process.env[keys[0]] = "test-snap";
  process.env[keys[1]] = secret;
  assert.equal((await send({ action: "connect" }, { headers: { origin: "https://invalid.example" } })).status, 403);
  assert.equal((await send({ action: "status" }, { headers: { host: "office.hrb.it.com" } })).status, 403);
  actor = null;
  assert.equal((await send({ action: "connect" })).status, 403);
  actor = { id: 21 };
  assert.equal((await status(name)).state, "disconnected");
  assert.equal((await send({ action: "list", service: "files" })).status, 400);
  assert.equal((await send({ action: "connect", services: ["mail"] })).status, 400);
  assert.equal(calls.length, 0);
  const begin = await send({ action: "connect" });
  const target = new URL(begin.body.url), state = target.searchParams.get("state");
  assert.equal(target.origin, "https://accounts.snapchat.com");
  assert.equal(target.searchParams.get("redirect_uri"), origin + path);
  assert.equal(begin.cookie.name, "__Host-hrb-owner-snapchat");
  assert.equal(begin.cookie.options.httpOnly, true);
  assert.equal(begin.cookie.options.secure, true);
  const cookies = { [begin.cookie.name]: begin.cookie.value };
  const query = { state, code };
  assert.match((await request(path, { query })).location, /result=changed$/);
  assert.equal(calls.length, 0);
  respond = u => {
    if (u.hostname === "accounts.snapchat.com") return Response.json({ ...token, scope: target.searchParams.get("scope") });
    if (u.hostname === "kit.snapchat.com") return Response.json({ data:{ me:{ externalId:"private-subject", displayName:"اسم الاختبار" } } });
    throw Error("Unexpected host");
  };
  const result = await request(path, { cookies, query });
  assert.equal(result.location, "/admin/agent-console?connect=snapchat&provider=snapchat&result=linked");
  assert.equal(result.cleared, begin.cookie.name);
  assert.match((await request(path, { cookies, query })).location, /result=changed$/);
  const saved = await status(name);
  assert.deepEqual(saved, { state:"connected", version:saved.version, displayName:"اسم الاختبار" });
  assert.equal((await status("google")).state, "disconnected");
  assert.equal((await send({ action: "disconnect", version: randomUUID() })).status, 409);
  assert.deepEqual((await send({ action: "disconnect", version: saved.version })).body, { state: "disconnected" });
  assert.deepEqual(await status(name), { state: "disconnected" });
  assert.doesNotMatch(JSON.stringify(audits), /private-subject|اسم الاختبار|synthetic-|owner-browser/);
});
