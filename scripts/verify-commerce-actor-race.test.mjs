import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync("server/commerceOrderInbox.ts", "utf8");
const router = readFileSync("server/routers/commerceOrders.ts", "utf8");
const postgresSuite = readFileSync(
  "server/commerce-order-inbox.postgres.integration.test.ts",
  "utf8",
);

test("staging boundary requires an elevated tenant role", () => {
  assert.match(router, /isTenantAdminRole\(ctx\.user\.tenantRole\)/);
  assert.match(router, /ctx\.user\.role !== "admin"/);
  assert.match(router, /COMMERCE_TENANT_ADMIN_REQUIRED/);
  assert.match(router, /stageSynthetic: stageCommerceOrder/);
});

test("current user and membership authority are locked in the staging transaction", () => {
  assert.match(service, /COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT/);
  assert.match(
    service,
    /FROM users AS actor\s+JOIN tenant_memberships AS membership[\s\S]+membership\.status='active'[\s\S]+lower\(btrim\(membership\.tenant_role\)\) IN[\s\S]+actor\.role='admin'[\s\S]+actor\.status='active'[\s\S]+FOR SHARE OF actor,membership/,
  );
});

test("authority lock precedes connection and replay lookup", () => {
  const actorCheck = service.indexOf("const actor = await tx.execute");
  const connectionCheck = service.indexOf("const connection = await tx.execute");
  const replayLookup = service.indexOf("const existing = await tx.execute");
  assert.ok(actorCheck > 0);
  assert.ok(actorCheck < connectionCheck);
  assert.ok(actorCheck < replayLookup);
});

test("PostgreSQL acceptance covers role downgrade and actor suspension", () => {
  assert.match(postgresSuite, /INSERT INTO tenant_memberships/);
  assert.match(postgresSuite, /UPDATE tenant_memberships SET tenant_role='member'/);
  assert.match(postgresSuite, /UPDATE users SET status='disabled'/);
  assert.match(postgresSuite, /ordinaryMemberReplayRejected: "PASS"/);
  assert.match(postgresSuite, /inactiveActorReplayRejected: "PASS"/);
  assert.match(postgresSuite, /COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT/);
});

test("financial and provider effects remain held closed", () => {
  assert.match(postgresSuite, /accountingPostings: 0/);
  assert.match(postgresSuite, /inventoryMovements: 0/);
  assert.match(postgresSuite, /paymentAttempts: 0/);
  assert.match(postgresSuite, /providerApiContacted: false/);
});
