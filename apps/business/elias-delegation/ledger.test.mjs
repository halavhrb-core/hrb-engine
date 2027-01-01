import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import { postgresPlanner } from "./ledger.mjs";

const url = process.env.HRB_ELIAS_TEST_DB?.trim();
test("isolated PostgreSQL delegation ledger", { skip: !url }, async t => {
  const target = new URL(url);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
      target.pathname !== "/elias_test" || target.search || target.hash)
    throw Error("Use a local isolated elias_test database");
  const { default: pg } = await import("pg");
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  t.after(() => db.end());
  const ddl = readFileSync(new URL("./ledger.sql", import.meta.url), "utf8");
  assert.equal(ddl.match(/CREATE TABLE/g)?.length, 1);
  await db.query(ddl.replace("CREATE TABLE", "CREATE TEMPORARY TABLE"));
  const pair = crypto.generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ type: "spki", format: "pem" });
  const principal = { id: 8, role: "admin", status: "active", tenantId: "platform" };
  const ctx = { owner: principal, revision: "a".repeat(40), scope: "business",
    noProgress: 0, availableAgents: ["quality-review", "integrations", "ai-automation"] };
  const instance = (c = ctx) => postgresPlanner({ db, verifiedContext: async () => c, publicKey });
  const sign = job => {
    const signed = JSON.stringify(job);
    return { signed, signature: crypto.sign(null, Buffer.from(signed), pair.privateKey).toString("base64url") };
  };
  const count = async () => (await db.query("SELECT count(*)::int AS n FROM pg_temp.madar_elias_plan_ledger")).rows[0].n;
  const task = "quality.review";
  const hash = "b".repeat(64);

  await t.test("rejects unverified scope, disabled agent, inactive owner, write and stop before inserts", async () => {
    for (const patch of [{ scope: "house" }, { availableAgents: [] }, { owner: null },
      { owner: { ...principal, status: "blocked" } }, { owner: { ...principal, tenantId: "demo" } },
      { owner: { ...principal, isCron: true } }, { revision: "main" }])
      assert.equal((await instance({ ...ctx, ...patch }).reserve(task, hash)).status, "DENIED");
    assert.equal((await instance({ ...ctx, noProgress: 2 }).reserve(task, hash)).status, "STOPPED");
    assert.equal((await instance().reserve("gmail.send", hash)).status, "DENIED");
    assert.equal(await count(), 0);
  });

  await t.test("competing planner objects on one test session record one immutable result", async () => {
    const one = instance(), two = instance();
    const [a, b] = await Promise.all([one.reserve(task, hash), two.reserve(task, hash)]);
    assert.equal(a.status, "RESERVED");
    assert.deepEqual(b, { status: "DUPLICATE" });
    const envelope = sign(a.claims);
    const receipts = await Promise.all([one.record(envelope), two.record(envelope)]);
    assert.deepEqual(receipts.map(r => r.status).sort(), ["DUPLICATE", "PLAN_RECORDED"]);
    assert.ok(receipts.every(r => !r.executed));
    assert.equal(await count(), 1);
    await db.query("UPDATE pg_temp.madar_elias_plan_ledger SET expires_at = now() - interval '1 minute'");
    assert.equal((await two.reserve(task, hash)).status, "DUPLICATE");
  });

  await t.test("lease rotates without replacing the original request, stale signatures cannot commit", async () => {
    const ledger = instance();
    const first = await ledger.reserve("drive.connection.read", hash);
    const old = sign(first.claims);
    await db.query("UPDATE pg_temp.madar_elias_plan_ledger SET expires_at = now() - interval '1 minute' WHERE request_id = $1", [first.claims.requestId]);
    assert.equal((await ledger.record(old)).status, "BLOCKED_LEDGER");
    const fresh = await ledger.reserve("drive.connection.read", hash);
    assert.equal(first.claims.requestId, fresh.claims.requestId);
    assert.notEqual(first.claims.lease.id, fresh.claims.lease.id);
    assert.equal(Number(fresh.leaseVersion), 2);
    assert.equal((await ledger.record(old)).status, "BLOCKED_LEDGER");
    assert.equal((await ledger.record(sign(fresh.claims))).status, "PLAN_RECORDED");
  });

  await t.test("checks current owner, revision, stop and availability again before commit", async () => {
    const ledger = instance();
    const held = await ledger.reserve("automation.review", hash);
    const envelope = sign(held.claims);
    for (const patch of [{ owner: { ...principal, id: 11 } }, { revision: "f".repeat(40) },
      { noProgress: 2 }, { availableAgents: [] }])
      assert.equal((await instance({ ...ctx, ...patch }).record(envelope)).status, "BLOCKED_LEDGER");
    assert.equal((await ledger.record(sign({ ...held.claims, artifactSha256: "c".repeat(64) }))).status, "BLOCKED_LEDGER");
    assert.equal((await ledger.record({ ...envelope, signed: envelope.signed + " " })).status, "DENIED");
    assert.equal((await ledger.record(envelope)).status, "PLAN_RECORDED");
    assert.equal(await count(), 3);
  });
});
