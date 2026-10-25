import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  GUIDANCE_PROGRESS_LEVELS,
  SECTOR_GUIDANCE_IDS,
  assertGuidanceTask,
  guidanceAttemptMetrics,
  sectorGuidanceCatalog,
} from "../shared/sector-guidance.ts";

test("W07 exposes exactly three bounded customer tracks", () => {
  assert.deepEqual(SECTOR_GUIDANCE_IDS, ["GROCERY_RETAIL", "PARTS_WORKSHOP", "EXISTING_ECOMMERCE"]);
  assert.equal(sectorGuidanceCatalog().length, 3);
});

test("each track has one message, one CTA and one first task", () => {
  for (const guide of sectorGuidanceCatalog()) {
    assert.ok(guide.messageAr.trim());
    assert.deepEqual(Object.keys(guide.cta).sort(), ["labelAr", "path"]);
    assert.ok(guide.cta.labelAr.trim());
    assert.ok(guide.cta.path.startsWith("/"));
    assert.ok(guide.firstTask.code);
    assert.equal(guide.firstTask.path, guide.cta.path);
  }
});

test("e-commerce is a channel overlay, not a new business sector", () => {
  const ecommerce = sectorGuidanceCatalog().find(item => item.id === "EXISTING_ECOMMERCE")!;
  assert.equal(ecommerce.sourceKind, "CHANNEL_OVERLAY");
  assert.ok(!ecommerce.sourceActivityIds.includes("ECOMMERCE"));
  assert.match(ecommerce.messageAr, /متجرك الحالي/);
});

test("grocery and parts guidance reuse canonical activity identifiers", () => {
  const [grocery, parts] = sectorGuidanceCatalog();
  assert.deepEqual(grocery.sourceActivityIds, ["SUPERMARKET_GROCERY"]);
  assert.deepEqual(parts.sourceActivityIds, ["SPARE_PARTS", "WORKSHOP"]);
});

test("the learning ladder has four fixed evidence-gated levels", () => {
  assert.deepEqual(GUIDANCE_PROGRESS_LEVELS, [
    "SIMULATION", "DAILY_OPERATION", "AUTHORIZED_INTEGRATION", "DELEGATED_AUTOMATION",
  ]);
  for (const guide of sectorGuidanceCatalog()) {
    assert.deepEqual(guide.progression.map(level => level.level), GUIDANCE_PROGRESS_LEVELS);
    assert.equal(guide.progression.filter(level => /تفويض|إيصال|موافقة|حفظ/.test(level.gateAr)).length >= 2, true);
  }
});

test("video claims remain briefs until a playable asset exists", () => {
  for (const guide of sectorGuidanceCatalog()) {
    assert.equal(guide.explainerVideo.status, "BRIEF_ONLY");
    assert.equal(guide.explainerVideo.assetRef, null);
  }
});

test("task identity is deterministic and mismatches fail closed", () => {
  assert.doesNotThrow(() => assertGuidanceTask("GROCERY_RETAIL", "GROCERY_SCAN_TO_REORDER"));
  assert.throws(() => assertGuidanceTask("GROCERY_RETAIL", "PARTS_SEARCH_TO_SERVICE_DRAFT"), /TASK_MISMATCH/);
});

test("incomplete duration and resume outcome remain unknown, not zero", () => {
  assert.deepEqual(guidanceAttemptMetrics({
    state: "STARTED", startedAt: "2026-10-25T07:00:00Z", completedAt: null, errorCount: 0, resumeCount: 0,
  }), {
    completed: false, durationMs: null, errorCount: 0, resumeCount: 0, resumeSucceeded: null,
  });
});

test("completed attempts measure duration, errors and successful resume", () => {
  assert.deepEqual(guidanceAttemptMetrics({
    state: "COMPLETED", startedAt: "2026-10-25T07:00:00Z", completedAt: "2026-10-25T07:02:30Z",
    errorCount: 2, resumeCount: 1,
  }), {
    completed: true, durationMs: 150000, errorCount: 2, resumeCount: 1, resumeSucceeded: true,
  });
});

test("W07 router is shaped for nesting under the existing sector-template namespace", () => {
  const router = readFileSync(new URL("../server/routers/sectorGuidance.ts", import.meta.url), "utf8");
  assert.match(router, /export const sectorGuidanceRouter = router/);
  assert.match(router, /catalog:\s*tenantProcedure/);
  assert.equal((router.match(/admittedTenantProcedure\.input/g) ?? []).length, 5);
  assert.doesNotMatch(router, /tenantId:\s*z\./);
});

test("store provides replay-safe tenant and actor scoped persistence", () => {
  const store = readFileSync(new URL("../server/services/sectorGuidanceStore.ts", import.meta.url), "utf8");
  assert.match(store, /pg_advisory_xact_lock/);
  assert.match(store, /WHERE tenant_id=\$\{input\.tenantId\}/);
  assert.match(store, /actor_open_id !== input\.actorOpenId/);
  assert.match(store, /SECTOR_GUIDANCE_IDEMPOTENCY_CONFLICT/);
  assert.doesNotMatch(store, /fetch\(|axios|https?:\/\//i);
});

test("migration stores actual metrics and immutable idempotent events", () => {
  const migration = readFileSync(new URL("../drizzle/0074_sector_guidance_attempts.sql", import.meta.url), "utf8");
  for (const column of ["error_count", "resume_count", "started_at", "completed_at"]) assert.match(migration, new RegExp(column));
  assert.match(migration, /UNIQUE \(tenant_id,idempotency_key\)/);
  assert.match(migration, /UNIQUE \(tenant_id,attempt_id,operation_key\)/);
  assert.match(migration, /BEFORE UPDATE OR DELETE ON tenant_sector_guidance_events/);
  assert.match(migration, /TENANT_SECTOR_GUIDANCE_EVENTS_ARE_APPEND_ONLY/);
});
