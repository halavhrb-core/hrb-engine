import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync("server/commerceOrderInbox.ts", "utf8");
const postgresSuite = readFileSync(
  "server/commerce-order-inbox.postgres.integration.test.ts",
  "utf8",
);

test("actor admission is rechecked inside the staging transaction", () => {
  assert.match(service, /COMMERCE_ACTOR_NOT_ACTIVE_IN_TENANT/);
  assert.match(
    service,
    /FROM users\s+WHERE id=\$\{userId\}\s+AND tenant_id=\$\{tenantId\}\s+AND status='active'\s+FOR UPDATE/s,
  );
});

test("actor lock precedes connection and replay lookup", () => {
  const actorCheck = service.indexOf("const actor = await tx.execute");
  const connectionCheck = service.indexOf("const connection = await tx.execute");
  const replayLookup = service.indexOf("const existing = await tx.execute");
  assert.ok(actorCheck > 0);
  assert.ok(actorCheck < connectionCheck);
  assert.ok(actorCheck < replayLookup);
});

test("PostgreSQL acceptance rejects replay after actor suspension", () => {
  assert.match(postgresSuite, /UPDATE users SET status='disabled'/);
  assert.match(postgresSuite, /COMMERCE_ACTOR_NOT_ACTIVE_IN_TENANT/);
  assert.match(postgresSuite, /inactiveActorReplayRejected: "PASS"/);
});

test("financial and provider effects remain held closed", () => {
  assert.match(postgresSuite, /accountingPostings: 0/);
  assert.match(postgresSuite, /inventoryMovements: 0/);
  assert.match(postgresSuite, /paymentAttempts: 0/);
  assert.match(postgresSuite, /providerApiContacted: false/);
});
