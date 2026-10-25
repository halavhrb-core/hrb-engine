import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../drizzle/0074_sector_guidance_attempts.sql", import.meta.url), "utf8");
const lifecycleMigration = await readFile(new URL("../drizzle/0075_sector_guidance_abandonment.sql", import.meta.url), "utf8");
const store = await readFile(new URL("../server/services/sectorGuidanceStore.ts", import.meta.url), "utf8");
const router = await readFile(new URL("../server/routers/sectorGuidance.ts", import.meta.url), "utf8");
const guidance = await readFile(new URL("../shared/sector-guidance.ts", import.meta.url), "utf8");
const integration = await readFile(new URL("../server/services/sectorGuidanceStore.integration.test.ts", import.meta.url), "utf8");

test("only three required tracks and four maturity levels exist", () => {
  for (const id of ["GROCERY_RETAIL", "PARTS_WORKSHOP", "EXISTING_ECOMMERCE"]) assert.match(guidance, new RegExp(id));
  for (const level of ["SIMULATION", "DAILY_OPERATION", "AUTHORIZED_INTEGRATION", "DELEGATED_AUTOMATION"]) assert.match(guidance, new RegExp(level));
});

test("e-commerce remains an overlay with no fabricated connector", () => {
  assert.match(guidance, /sourceKind: "CHANNEL_OVERLAY"/);
  assert.doesNotMatch(router, /salla|zid|shopify|woocommerce/i);
  assert.match(router, /externalConnectionsEnabled: false/);
});

test("attempts are tenant and actor scoped without client tenant input", () => {
  assert.match(store, /tenant_id=\$\{input\.tenantId\}/);
  assert.match(store, /actor_open_id !== input\.actorOpenId/);
  assert.doesNotMatch(router, /tenantId:\s*z\./);
});

test("start, resume, error, abandonment and completion operations are idempotent", () => {
  assert.match(migration, /tenant_sector_guidance_attempt_key_uq/);
  assert.match(migration, /tenant_sector_guidance_event_operation_uq/);
  assert.match(store, /operation_key=\$\{input\.operationKey\}/);
  assert.match(store, /return \{ attempt, replayed: true \}/);
});

test("abandonment is explicit, fixed-code and terminal", () => {
  assert.match(lifecycleMigration, /ATTEMPT_ABANDONED/);
  assert.match(store, /SET state='ABANDONED'/);
  assert.match(router, /reasonCode: z\.enum\(GUIDANCE_STOP_REASONS\)/);
  assert.match(store, /SECTOR_GUIDANCE_ATTEMPT_ABANDONED/);
});

test("recent actor readback is bounded, cursor-stable and privacy minimized", () => {
  assert.match(store, /listRecentSectorGuidanceAttempts/);
  assert.match(store, /\(a\.updated_at,a\.attempt_id\) </);
  assert.match(store, /statement_timestamp\(\) AS snapshot_at/);
  assert.match(store, /stop_reason_code/);
  assert.match(store, /nextAction/);
  assert.match(store, /LIMIT \$\{pageSize\}/);
  assert.match(store, /redacted: true/);
  assert.match(router, /recent:[\s\S]*min\(1\)\.max\(20\)/);
  assert.match(router, /SECTOR_GUIDANCE_LIST_CURSOR_INCOMPLETE/);
  assert.match(router, /errorCode: z\.enum\(GUIDANCE_ERROR_CODES\)/);
});

test("events are append-only and no business write is present", () => {
  assert.match(migration, /BEFORE UPDATE OR DELETE ON tenant_sector_guidance_events/);
  assert.doesNotMatch(store, /inventory_movements|journal_entries|invoices|sales_orders|purchase_orders/);
});

test("incomplete measurements stay null and do not become zero", () => {
  assert.match(guidance, /completedMs === null \? null/);
  assert.doesNotMatch(guidance, /durationMs:\s*0/);
});

test("live gate declares replay, isolation, restart and immutable-event coverage", () => {
  for (const marker of ["replays", "changed input", "two tenants", "resume", "error", "completion", "foreign tenant", "append-only"]) {
    assert.match(integration.toLowerCase(), new RegExp(marker));
  }
});

test("catalog is readable but measurement writes require admitted tenants", () => {
  assert.match(router, /catalog: tenantProcedure/);
  assert.equal((router.match(/admittedTenantProcedure\.input/g) ?? []).length, 7);
});
