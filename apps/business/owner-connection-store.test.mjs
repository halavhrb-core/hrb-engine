import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { registerHooks } from "node:module";
import { randomBytes } from "node:crypto";

// Run the actual grant store and secretCrypto with an isolated relational
// fixture. Adapt only PostgreSQL casts, time and locks for in-memory SQLite.
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE integration_registry(
  id INTEGER PRIMARY KEY, tenant_id TEXT NOT NULL, integration_type TEXT NOT NULL,
  name TEXT NOT NULL, config TEXT, status TEXT, is_enabled BOOLEAN, updated_at TEXT
)`);
export function sql(parts, ...values) {
  let text = parts[0];
  const params = [];
  for (const [i, value] of values.entries()) {
    if (value?.params) {
      text += value.text;
      params.push(...value.params);
    } else {
      text += "?";
      params.push(value);
    }
    text += parts[i + 1];
  }
  return { text, params };
}
function execute({ text, params }) {
  const statement = text.replace("::jsonb", "").replace(" FOR UPDATE", "").replace("NOW()", "CURRENT_TIMESTAMP");
  return { rows: db.prepare(statement).all(...params) };
}
let queue = Promise.resolve();
export async function getDb() {
  return {
    execute,
    transaction(action) {
      const current = queue.then(async () => {
        let locked = false;
        db.exec("BEGIN IMMEDIATE");
        try {
          const result = await action({
            execute(statement) {
              if (!locked) {
                assert.match(statement.text, /^SELECT pg_advisory_xact_lock/);
                locked = true;
                return { rows: [] };
              }
              return execute(statement);
            },
          });
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      });
      queue = current.catch(() => {});
      return current;
    },
  };
}

let ownerConnectionStore, ownerConnectionStoreReady;
before(async () => {
  const source = new URL("../../server/auth/ownerConnectionStore.ts", import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === source) {
        if (specifier === "../db" || specifier === "drizzle-orm")
          return { shortCircuit: true, url: import.meta.url };
        if (specifier === "../_core/secretCrypto") return next(specifier + ".ts", context);
      }
      return next(specifier, context);
    },
  });
  try {
    ({ ownerConnectionStore, ownerConnectionStoreReady } = await import(source));
  } finally { hook.deregister(); }
});
beforeEach(() => {
  db.exec("DELETE FROM integration_registry");
  process.env.HRB_APP_SCOPE = "business";
  process.env.HRB_SECRET_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.DATABASE_URL = "postgres://test.invalid";
});
after(() => db.close());
const nonce = () => randomBytes(32).toString("base64url");
const grant = {
  email: "reader@example.invalid", accessToken: "synthetic-access-token", refreshToken: "synthetic-refresh-token",
  scopes: ["https://www.googleapis.com/auth/gmail.readonly"], expiresAt: 1_900_000_000_000,
};
const records = () => db.prepare("SELECT * FROM integration_registry ORDER BY id").all();

test("a fresh request restores the encrypted grant only for its owner, client and provider", async () => {
  const primary = ownerConnectionStore(1, "client");
  assert.equal(await primary.save(grant, null), true);
  const stored = await ownerConnectionStore(1, "client", "google").read();
  assert.ok(stored.version);
  assert.ok(stored.bindingVersion);
  assert.notEqual(stored.version, stored.bindingVersion);
  assert.deepEqual(stored, { ...grant, version: stored.version, bindingVersion: stored.bindingVersion });
  assert.equal(await ownerConnectionStore(2, "client").read(), null);
  assert.equal(await ownerConnectionStore(1, "other").read(), null);
  assert.equal(await ownerConnectionStore(1, "client", "microsoft").read(), null);
  const [row] = records();
  assert.equal(row.tenant_id, "platform");
  assert.equal(row.status, "DISABLED");
  assert.equal(row.is_enabled, 0);
  assert.match(row.integration_type, /^elias_owner_[\w-]{43}$/);
  assert.deepEqual(Object.keys(JSON.parse(row.config)), ["ownerConnection"]);
  for (const text of [grant.email, grant.refreshToken, grant.accessToken, ...grant.scopes])
    assert.ok(!JSON.stringify(row).includes(text));
});

test("one-off encrypted state expires, supersedes earlier attempts and survives only one redemption", async t => {
  const store = ownerConnectionStore(1, "client");
  const [first, second] = [nonce(), nonce()];
  await store.issueState(first, "old");
  await store.issueState(second, "synthetic-verifier");
  assert.ok(!records()[0].config.includes(second));
  assert.ok(!records()[0].config.includes("synthetic-verifier"));
  assert.equal(await ownerConnectionStore(2, "client").consumeState(second), null);
  assert.equal(await store.consumeState(first), null);
  assert.deepEqual(await Promise.all([store.consumeState(second), store.consumeState(second)]), ["synthetic-verifier", null]);
  assert.equal(records().length, 0);
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  await store.issueState(first, "late");
  Date.now.mock.mockImplementation(() => now + 600_000);
  assert.equal(await store.consumeState(first), null);
  assert.equal(records().length, 0);
});

test("stale refresh, stale disconnect, and post-disconnect callback cannot restore a previous grant", async () => {
  const store = ownerConnectionStore(1, "client");
  assert.deepEqual(await Promise.all([store.save(grant, null), store.save(grant, null)]), [true, false]);
  const { version } = await store.read();
  const state = nonce();
  await store.issueState(state, "pending");
  assert.equal((await store.read()).version, version);
  assert.equal(await store.save({ ...grant, refreshToken: "rotated" }, version), true);
  assert.equal(await store.save(grant, version), false);
  assert.equal(await store.remove(version), false);
  const current = await store.read();
  assert.equal(current.refreshToken, "rotated");
  assert.equal(await store.remove(current.bindingVersion), true);
  assert.equal(await store.consumeState(state), null);
  assert.equal(await store.save(grant, current.version), false);
  assert.equal(await store.read(), null);
});

test("a swapped ciphertext or wrong key fails closed without replacing the existing grant", async () => {
  const store = ownerConnectionStore(1, "client");
  await store.save(grant, null);
  await ownerConnectionStore(2, "client").save(grant, null);
  const [one, two] = records();
  db.prepare("UPDATE integration_registry SET config=? WHERE id=?").run(two.config, one.id);
  await assert.rejects(store.read(), /store unavailable/);
  await assert.rejects(store.save(grant, null), /store unavailable/);
  db.prepare("UPDATE integration_registry SET config=? WHERE id=?").run(one.config, one.id);
  process.env.HRB_SECRET_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  await assert.rejects(store.read(), /store unavailable/);
  assert.deepEqual(records(), [one, two]);
});

test("pending reconnect cannot erase the verified account or access another tenant with the same key", async () => {
  const store = ownerConnectionStore(1, "client");
  await store.save(grant, null);
  const [row] = records();
  db.prepare("UPDATE integration_registry SET tenant_id='other' WHERE id=?").run(row.id);
  assert.equal(await store.read(), null);
  const state = nonce();
  await store.issueState(state, "verifier");
  assert.equal(await store.consumeState(state), "verifier");
  assert.deepEqual(records().map(r => ({ ...r })), [{ ...row, tenant_id: "other" }]);
  assert.equal(await store.save(grant, null), true);
  const current = await store.read();
  await store.issueState(state, "reconnect");
  assert.equal(await store.consumeState(state), "reconnect");
  assert.deepEqual(await store.read(), current);
});

test("incomplete tokens and invalid configuration never yield a persistent grant", async () => {
  assert.equal(ownerConnectionStoreReady(), true);
  const store = ownerConnectionStore(1, "client");
  await assert.rejects(store.save({ ...grant, refreshToken: "" }, null));
  await assert.rejects(store.issueState("short", "a"));
  process.env.HRB_APP_SCOPE = "office";
  assert.equal(ownerConnectionStoreReady(), false);
  await assert.rejects(store.read());
  process.env.HRB_APP_SCOPE = "business";
  process.env.HRB_SECRET_ENCRYPTION_KEY = "missing";
  assert.equal(ownerConnectionStoreReady(), false);
  await assert.rejects(store.save(grant, null));
  assert.equal(records().length, 0);
});

test("only the latest live claim can commit consent and a refresh rotates only the private revision", async () => {
  const store = ownerConnectionStore(1, "client");
  const [first, second, firstClaim, secondClaim] = [nonce(), nonce(), nonce(), nonce()];
  assert.equal(await store.issueState(first, "first", null), true);
  assert.equal(await store.consumeState(first, firstClaim), "first");
  assert.equal(await store.consumeState(first, nonce()), null);
  assert.equal(await store.issueState(second, "second", null), true);
  assert.equal(await store.complete(grant, null, firstClaim), false);
  assert.equal(await store.consumeState(second, secondClaim), "second");
  assert.equal(await store.complete(grant, null, firstClaim), false);
  assert.equal(await store.complete(grant, null, secondClaim), true);
  const a = await store.read();
  assert.equal(await store.complete(grant, a.bindingVersion, secondClaim), false);
  assert.equal(await store.issueState(first, "stale", null), false);
  assert.equal(await store.issueState(first, "update", a.bindingVersion), true);
  assert.equal(await store.consumeState(first, firstClaim), "update");
  assert.equal(await store.save({ ...grant, accessToken: "rotated" }, a.version), true);
  const b = await store.read();
  assert.notEqual(a.version, b.version);
  assert.equal(a.bindingVersion, b.bindingVersion);
  assert.equal(await store.complete(grant, null, firstClaim), false);
  assert.equal(await store.complete(grant, a.bindingVersion, firstClaim), true);
  const c = await store.read();
  assert.notEqual(b.bindingVersion, c.bindingVersion);
  assert.notEqual(b.version, c.version);
  assert.equal(await store.remove(b.bindingVersion), false);
  assert.equal(await store.save({ ...grant, email: "other@example.invalid" }, c.version), false);
  assert.equal(await store.save({ ...grant, scopes: ["different"] }, c.version), false);
  assert.equal(await store.save(grant, b.version), false);
});

test("a claim expires during exchange and cannot restore a disconnected owner", async t => {
  const store = ownerConnectionStore(1, "client");
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const state = nonce(), claim = nonce();
  await store.issueState(state, "attempt", null);
  assert.equal(await store.consumeState(state, claim), "attempt");
  Date.now.mock.mockImplementation(() => now + 600_000);
  assert.equal(await store.complete(grant, null, claim), false);
  assert.equal(await store.read(), null);
  await store.save(grant, null);
  const a = await store.read();
  await store.issueState(state, "reconnect", a.bindingVersion);
  assert.equal(await store.consumeState(state, claim), "reconnect");
  assert.equal(await store.remove(a.bindingVersion), true);
  assert.equal(await store.complete(grant, a.bindingVersion, claim), false);
  assert.equal(await store.complete(grant, null, claim), false);
  assert.equal(records().length, 0);
});

test("Snap uses a separate encrypted app subject without making an email optional for other accounts", async () => {
  const snap = ownerConnectionStore(7, "app", "snapchat");
  const google = ownerConnectionStore(7, "app", "google");
  const initial = { ...grant, email: "", subject: "app-specific-user", scopes: ["user.external_id", "user.display_name"] };
  await assert.rejects(google.save(initial, null));
  await assert.rejects(google.save({ ...grant, subject: initial.subject }, null));
  await assert.rejects(snap.save(grant, null));
  await assert.rejects(snap.save({ ...initial, subject: "" }, null));
  const state = nonce(), claim = nonce();
  assert.ok(await snap.issueState(state, "attempt", null));
  assert.equal(await snap.consumeState(state, claim), "attempt");
  assert.ok(await snap.complete(initial, null, claim));
  const saved = await ownerConnectionStore(7, "app", "snapchat").read();
  assert.equal(saved.subject, initial.subject);
  assert.doesNotMatch(JSON.stringify(records()), /app-specific-user|synthetic-refresh-token/);
  assert.equal(await ownerConnectionStore(8, "app", "snapchat").read(), null);
  assert.equal(await google.read(), null);
  assert.equal(await snap.save({ ...initial, subject: "different" }, saved.version), false);
  assert.equal(await snap.save({ ...initial, accessToken: "rotated" }, saved.version), true);
  assert.equal((await snap.read()).subject, initial.subject);
  assert.ok(await snap.remove(saved.bindingVersion));
  assert.equal(await snap.read(), null);
});
