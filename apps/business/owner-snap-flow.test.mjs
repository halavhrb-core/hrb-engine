import { test, before, beforeEach } from "node:test";
import { registerHooks } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

let beginSnap, finishSnap, snapStatus, ConnectionFailure;
const session = "synthetic-owner-browser";
const subject = "synthetic-stable-subject";
const name = "حساب الاختبار";
const access = "synthetic-access";
const refresh = "synthetic-refresh";
const tokens = () => ({ accessToken: access, refreshToken: refresh, expiresAt: Date.now() + 3600000 });
const owner = () => ({ subject, displayName: name });
const digest = s => createHash("sha256").update(s).digest("base64url");
const fails = code => e => e instanceof ConnectionFailure && e.code === code;
let row, link, provider, calls;

before(async () => {
  const folder = new URL("../../server/auth/", import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(folder) && specifier === "./ownerProvider")
        return next(specifier + ".ts", context);
      return next(specifier, context);
    },
  });
  try {
    ({ beginSnap, finishSnap, snapStatus } = await import(folder + "ownerSnapFlow.ts"));
    ({ ConnectionFailure } = await import(folder + "ownerProvider.ts"));
  } finally { hook.deregister(); }
});

// Emulate the compare-and-swap store, including claims invalidated during provider calls.
beforeEach(() => {
  process.env.HRB_APP_SCOPE = "business";
  calls = [];
  row = { grant: null, pending: null };
  provider = {
    clientId: "synthetic-app",
    scopes: ["user.external_id", "user.display_name"],
    authorize(state, challenge) {
      return "https://snap.invalid/authorize?" + new URLSearchParams({ state, code_challenge: challenge });
    },
    async exchange(code, verifier) { calls.push(["exchange", code, verifier]); return tokens(); },
    async profile(token) { calls.push(["profile", token]); return owner(); },
    async refresh(token) {
      calls.push(["refresh", token]);
      return { ...tokens(), accessToken: "rotated-access", refreshToken: "rotated-refresh" };
    },
  };
  const binding = () => row.grant?.bindingVersion ?? null;
  const store = {
    async read() { return structuredClone(row.grant); },
    async issueState(state, raw, version) {
      if (version !== binding()) return false;
      row.pending = { state, raw };
      return true;
    },
    async consumeState(state, claim) {
      if (row.pending?.state !== state || row.pending.claim) return null;
      row.pending.claim = claim;
      return row.pending.raw;
    },
    async complete(grant, version, claim) {
      if (row.pending?.claim !== claim || version !== binding()) return false;
      row.grant = { ...structuredClone(grant), bindingVersion: randomUUID(), version: randomUUID() };
      row.pending = null;
      return true;
    },
    async save(grant, version) {
      if (version !== row.grant?.version) return false;
      row.grant = { ...structuredClone(grant), bindingVersion: binding(), version: randomUUID() };
      return true;
    },
  };
  link = { provider, store };
});

async function start() {
  const { url, verifier } = await beginSnap(link, session);
  const params = new URL(url).searchParams;
  const state = params.get("state");
  assert.match(state, /^elias1_[\w-]{43}$/);
  assert.equal(params.get("code_challenge"), digest(verifier));
  assert.equal(row.pending.raw.includes(verifier), false);
  assert.equal(row.pending.raw.includes(session), false);
  return [link, state, verifier, "synthetic-code", undefined, session];
}
async function connect() {
  const args = await start();
  assert.equal(await finishSnap(...args), "linked");
  assert.deepEqual(calls, [["exchange", args[3], args[2]], ["profile", access]]);
  calls.length = 0;
  return args;
}

test("reopening checks the live identity; only name and public version leave the server", async () => {
  assert.deepEqual(await snapStatus(link), { state: "disconnected" });
  const args = await connect();
  const grant = row.grant;
  assert.equal(grant.email, "");
  assert.equal(grant.subject, subject);
  assert.equal("displayName" in grant, false);
  await assert.rejects(finishSnap(...args), fails("changed"));
  assert.deepEqual(await snapStatus(link), { state: "connected", displayName: name, version: grant.bindingVersion });
  assert.deepEqual(calls, [["profile", access]]);
  provider.profile = async () => ({ subject, displayName: "اسم جديد" });
  assert.equal((await snapStatus(link)).displayName, "اسم جديد");
});

test("rejects wrong browser, PKCE verifier, stale state, denial and malformed code before exchange", async () => {
  for (const [index, value, code] of [
    [5, "another-session", "changed"], [2, "a".repeat(43), "invalid"], [4, "access_denied", "cancelled"],
    [4, "other-error", "blocked"], [3, ["code"], "invalid"], [3, "a b", "invalid"],
  ]) {
    const valid = await start();
    await assert.rejects(finishSnap(...valid.with(index, value)), fails(code));
    await assert.rejects(finishSnap(...valid), fails("changed"));
  }
  const stale = await start();
  await start();
  await assert.rejects(finishSnap(...stale), fails("changed"));
  assert.deepEqual(calls, []);
  assert.equal(row.grant, null);
});

test("a new attempt during the profile check invalidates the previous callback", async () => {
  provider.profile = async () => { await start(); return owner(); };
  await assert.rejects(finishSnap(...await start()), fails("changed"));
  assert.equal(row.grant, null);
});

test("consent, a status check and a token refresh cannot replace the bound subject", async () => {
  await connect();
  provider.profile = async () => ({ subject: subject.toUpperCase(), displayName: name });
  const prior = structuredClone(row.grant);
  await assert.rejects(finishSnap(...await start()), fails("changed"));
  assert.deepEqual(await snapStatus(link), { state: "blocked", version: prior.bindingVersion });
  row.grant.expiresAt = prior.expiresAt = 1;
  assert.deepEqual(await snapStatus(link), { state: "blocked", version: prior.bindingVersion });
  assert.deepEqual(row.grant, prior);
});

test("a scope change in flight or a malformed stored grant is never used", async () => {
  const args = await start();
  provider.scopes.push("extra");
  await assert.rejects(finishSnap(...args), fails("changed"));
  provider.scopes.pop();
  await connect();
  const prior = structuredClone(row.grant);
  for (const patch of [{ scopes: [] }, { scopes: ["user.external_id", "user.external_id"] },
    { scopes: [...prior.scopes, "write"] }, { email: "other@example.invalid" }, { subject: "" }]) {
    row.grant = { ...prior, ...patch };
    assert.equal((await snapStatus(link)).state, "blocked");
    await assert.rejects(beginSnap(link, session), fails("blocked"));
  }
  assert.deepEqual(calls, []);
});

test("expiring credentials rotate after verification and keep the public version", async () => {
  await connect();
  const prior = row.grant;
  prior.expiresAt = Date.now() + 1_000;
  assert.deepEqual(await snapStatus(link), { state: "connected", displayName: name, version: prior.bindingVersion });
  assert.deepEqual(calls, [["refresh", refresh], ["profile", "rotated-access"]]);
  assert.equal(row.grant.refreshToken, "rotated-refresh");
  assert.equal(row.grant.subject, subject);
  assert.notEqual(row.grant.version, prior.version);
});

test("early expiry triggers one refresh, but provider errors never return profile data", async () => {
  await connect();
  provider.profile = async token => {
    if (token === access) throw new ConnectionFailure("expired");
    return owner();
  };
  assert.equal((await snapStatus(link)).state, "connected");
  assert.deepEqual(calls, [["refresh", refresh]]);
  for (const [err, state] of [[new ConnectionFailure("blocked"), "blocked"], [new Error(access), "temporary"]]) {
    provider.profile = async () => { throw err; };
    assert.deepEqual(await snapStatus(link), { state, version: row.grant.bindingVersion });
  }
  row.grant.expiresAt = 1;
  provider.refresh = async () => { throw new ConnectionFailure("expired"); };
  assert.deepEqual(await snapStatus(link), { state: "expired", version: row.grant.bindingVersion });
});

test("a racing disconnect, rotation or replacement cannot show a stale name or expiration", async () => {
  await connect();
  row.grant.expiresAt = 1;
  provider.refresh = async () => {
    row.grant.version = randomUUID();
    throw new ConnectionFailure("expired");
  };
  assert.deepEqual(await snapStatus(link), { state: "temporary" });
  provider.refresh = async () => { row.grant.version = randomUUID(); return tokens(); };
  assert.deepEqual(await snapStatus(link), { state: "temporary" });
  row.grant.expiresAt = tokens().expiresAt;
  provider.profile = async () => { row.grant = null; return owner(); };
  assert.deepEqual(await snapStatus(link), { state: "temporary" });
  assert.equal(row.grant, null);
});

test("every entry point is closed outside Madar", async () => {
  const args = await start();
  process.env.HRB_APP_SCOPE = "other";
  await assert.rejects(beginSnap(link, session), fails("unavailable"));
  await assert.rejects(finishSnap(...args), fails("unavailable"));
  await assert.rejects(snapStatus(link), fails("unavailable"));
  assert.deepEqual(calls, []);
});
