import { afterEach, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { ConnectionFailure } from "../../server/auth/ownerProvider.ts";

const callback = "https://hrb.it.com/api/auth/owner/snapchat/callback";
const tokenUrl = "https://accounts.snapchat.com/accounts/oauth2/token";
const scope = "https://auth.snapchat.com/oauth2/api/user";
const scopes = [scope + ".external_id", scope + ".display_name"];
const state = "elias1_" + "S".repeat(43);
const verifier = "T".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const config = {
  HRB_APP_SCOPE: "business",
  HRB_OWNER_SNAP_CLIENT_ID: "synthetic-snap-client",
  HRB_OWNER_SNAP_CLIENT_SECRET: "synthetic-secret",
};
const initialEnv = Object.entries(config).map(([key]) => [key, process.env[key]]);
const initialFetch = globalThis.fetch;
const credentials = {
  client_id: config.HRB_OWNER_SNAP_CLIENT_ID,
  client_secret: config.HRB_OWNER_SNAP_CLIENT_SECRET,
};
const grant = {
  access_token: "fake-access",
  refresh_token: "fake-refresh",
  expires_in: 3600,
  token_type: "Bearer",
  scope: scopes.join(" "),
};
let ownerSnap, calls, reply;

before(async () => {
  const source = new URL("../../server/auth/ownerSnap.ts", import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      return next(
        context.parentURL === source && specifier === "./ownerProvider" ? specifier + ".ts" : specifier,
        context,
      );
    },
  });
  try {
    ({ ownerSnap } = await import(source));
  } finally {
    hook.deregister();
  }
});

beforeEach(() => {
  Object.assign(process.env, config);
  calls = [];
  reply = () => Response.json(grant);
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), ...options });
    return reply();
  };
});
afterEach(() => {
  for (const [key, value] of initialEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalThis.fetch = initialFetch;
});

test("Snap cannot start outside Madar or without both server credentials", () => {
  for (const [key, value] of Object.entries(config)) {
    process.env[key] = key === "HRB_APP_SCOPE" ? "office" : " ";
    assert.equal(ownerSnap(), null);
    process.env[key] = value;
  }
  assert.equal(calls.length, 0);
});

test("personal consent is bound to state, S256 and the canonical Madar callback", () => {
  const snap = ownerSnap();
  assert.deepEqual(snap.scopes, scopes);
  assert.equal(snap.clientId, credentials.client_id);
  assert.ok(!JSON.stringify(snap).includes(credentials.client_secret));
  const auth = new URL(snap.authorize(state, challenge));
  assert.equal(auth.origin + auth.pathname, "https://accounts.snapchat.com/accounts/oauth2/auth");
  assert.deepEqual(Object.fromEntries(auth.searchParams), {
    client_id: credentials.client_id,
    redirect_uri: callback,
    response_type: "code",
    scope: scopes.join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  assert.ok(!auth.href.includes(verifier));
  assert.equal(calls.length, 0);
});

function assertPrivate(req) {
  assert.equal(req.credentials, "omit");
  assert.equal(req.referrerPolicy, "no-referrer");
  assert.equal(req.cache, "no-store");
  assert.equal(req.redirect, "error");
  assert.ok(req.signal instanceof AbortSignal);
}

test("server exchanges exactly one code, refreshes with rotated credentials and keeps the prior token when omitted", async () => {
  const snap = ownerSnap();
  const start = Date.now();
  const first = await snap.exchange("test/code+&=", verifier);
  assert.equal(first.accessToken, grant.access_token);
  assert.equal(first.refreshToken, grant.refresh_token);
  assert.ok(first.expiresAt >= start + 3_600_000 && first.expiresAt <= Date.now() + 3_600_000);
  reply = () => Response.json({ ...grant, access_token: "new-access", refresh_token: "new-refresh", scope });
  const rotated = await snap.refresh(first.refreshToken);
  assert.equal(rotated.accessToken, "new-access");
  assert.equal(rotated.refreshToken, "new-refresh");
  reply = () => Response.json({ access_token: "last", expires_in: 3600 });
  assert.equal((await snap.refresh(rotated.refreshToken)).refreshToken, "new-refresh");
  assert.equal(calls.length, 3);
  for (const req of calls) {
    assertPrivate(req);
    assert.equal(req.url, tokenUrl);
    assert.equal(req.method, "POST");
    assert.equal(req.headers["Content-Type"], "application/x-www-form-urlencoded");
    assert.ok(req.body instanceof URLSearchParams);
  }
  assert.deepEqual(
    calls.map((req) => Object.fromEntries(req.body)),
    [
      {
        ...credentials,
        grant_type: "authorization_code",
        code: "test/code+&=",
        code_verifier: verifier,
        redirect_uri: callback,
      },
      { ...credentials, grant_type: "refresh_token", refresh_token: grant.refresh_token },
      { ...credentials, grant_type: "refresh_token", refresh_token: "new-refresh" },
    ],
  );
});

test("identity is read from the Snap profile, requesting only externalId and displayName", async () => {
  const user = { externalId: "app-user+/=", displayName: "  مالك الحساب  ", extra: "private" };
  reply = () => Response.json({ data: { me: user } });
  assert.deepEqual(await ownerSnap().profile(grant.access_token), {
    subject: user.externalId,
    displayName: "مالك الحساب",
  });
  assert.equal(calls.length, 1);
  const req = calls[0];
  assertPrivate(req);
  const url = new URL(req.url);
  assert.equal(url.origin + url.pathname, "https://kit.snapchat.com/v1/me");
  assert.deepEqual([...url.searchParams], [["query", "{me{externalId displayName}}"]]);
  assert.equal(req.method, "GET");
  assert.equal(req.headers.Authorization, "Bearer " + grant.access_token);
  assert.equal(req.body, undefined);
});

test("partial or malformed profiles and GraphQL errors cannot produce a connected identity", async () => {
  const snap = ownerSnap();
  const valid = { externalId: "id", displayName: "name" };
  for (const change of [
    { externalId: undefined },
    { externalId: "a\nb" },
    { externalId: "a".repeat(257) },
    { displayName: "" },
    { displayName: "a\u202eb" },
    { displayName: "a".repeat(129) },
  ]) {
    reply = () => Response.json({ data: { me: { ...valid, ...change } } });
    await assert.rejects(snap.profile("access"), { code: "invalid" });
  }
  reply = () => Response.json({ data: { me: valid }, errors: [{ message: "private" }] });
  await assert.rejects(snap.profile("access"), { code: "invalid" });
});

test("invalid local inputs never cause an HTTP request", async () => {
  const snap = ownerSnap();
  assert.throws(() => snap.authorize("short", challenge), { code: "invalid" });
  assert.throws(() => snap.authorize(state, "bad"), { code: "invalid" });
  await assert.rejects(snap.exchange("code", "bad"), { code: "invalid" });
  await assert.rejects(snap.exchange("", verifier), { code: "invalid" });
  await assert.rejects(snap.refresh(""), { code: "invalid" });
  await assert.rejects(snap.profile("bad\r\ntoken"), { code: "invalid" });
  assert.equal(calls.length, 0);
});

test("refuse unexpected scopes and non-renewable or malformed tokens", async () => {
  const snap = ownerSnap();
  for (const unexpected of [
    scopes[0],
    "",
    scope + " snapchat-marketing-api",
    grant.scope + " " + scope + ".bitmoji.avatar",
  ]) {
    reply = () => Response.json({ ...grant, scope: unexpected });
    await assert.rejects(snap.exchange("code", verifier), { code: "blocked" });
    await assert.rejects(snap.refresh("token"), { code: "blocked" });
  }
  for (const change of [
    { refresh_token: undefined },
    { access_token: "bad token" },
    { expires_in: "3600" },
    { expires_in: 0 },
    { token_type: "Basic" },
  ]) {
    reply = () => Response.json({ ...grant, ...change });
    await assert.rejects(snap.exchange("code", verifier), { code: "invalid" });
  }
});

test("provider diagnostics never expose codes, secrets, upstream messages or network exceptions", async () => {
  const snap = ownerSnap();
  const safe = (code) => (e) =>
    e instanceof ConnectionFailure && e.code === code && e.message === code && !e.cause;
  for (const [error, code] of [
    ["invalid_grant", "expired"],
    ["invalid_client", "unavailable"],
    ["invalid_scope", "blocked"],
  ]) {
    reply = () => Response.json({ error, error_description: "private" }, { status: 400 });
    await assert.rejects(snap.refresh("token"), safe(code));
  }
  for (const [status, code] of [
    [401, "expired"],
    [403, "blocked"],
    [429, "temporary"],
    [503, "temporary"],
    [200, "invalid"],
  ]) {
    reply = () => new Response("private", { status });
    await assert.rejects(snap.profile("token"), safe(code));
  }
  reply = () => {
    throw new Error("private");
  };
  await assert.rejects(snap.exchange("code", verifier), safe("temporary"));
});
