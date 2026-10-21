import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const router = readFileSync(
  new URL("../server/routers/smartCaptureSpatial.ts", import.meta.url),
  "utf8",
);

function between(start, end) {
  const from = router.indexOf(start);
  const to = router.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `missing start anchor: ${start}`);
  assert.notEqual(to, -1, `missing end anchor: ${end}`);
  return router.slice(from, to);
}

test("readiness refresh preserves analysis and completed states", () => {
  const refresh = between("async function refreshReadiness", "async function zoneImages");
  assert.match(refresh, /WHEN status IN \('ANALYZING', 'COMPLETED'\) THEN status/);
});

test("measurement update joins the session and locks analysis state", () => {
  const save = between("saveMeasurements:", "beginMultipartTask:");
  assert.match(save, /UPDATE smart_capture_zones AS z/);
  assert.match(save, /FROM smart_capture_sessions AS s/);
  assert.match(save, /s\.tenant_id = z\.tenant_id/);
  assert.match(save, /s\.session_id = z\.session_id/);
  assert.match(save, /s\.status <> 'ANALYZING'/);
  assert.match(save, /s\.final_report IS NULL/);
  assert.match(save, /RETURNING z\.zone_id/);
});

test("failed measurement compare-and-set is explicit", () => {
  const save = between("saveMeasurements:", "beginMultipartTask:");
  assert.match(save, /if \(!updated\.rows\[0\]\)/);
  assert.match(save, /SMART_CAPTURE_MEASUREMENTS_LOCKED_FOR_ANALYSIS/);
});

test("finalize claims analysis before reading any zone snapshot", () => {
  const finalize = between("finalize:", "return { success: true, report: executive }");
  const claim = finalize.indexOf("const claim = await db.execute");
  const snapshot = finalize.indexOf("const zonesResult = await db.execute");
  assert.ok(claim >= 0, "analysis claim is missing");
  assert.ok(snapshot > claim, "zone snapshot must follow the analysis claim");
});

test("analysis claim is one-winner and final-report aware", () => {
  const finalize = between("finalize:", "return { success: true, report: executive }");
  assert.match(finalize, /SET status = 'ANALYZING'/);
  assert.match(finalize, /status <> 'ANALYZING'/);
  assert.match(finalize, /final_report IS NULL/);
  assert.match(finalize, /RETURNING session_id/);
  assert.match(finalize, /SMART_CAPTURE_ANALYSIS_ALREADY_STARTED_OR_COMPLETED/);
});

test("PostgreSQL acceptance covers immutable analyzed dimensions", () => {
  const integration = readFileSync(
    new URL("../server/smart-capture-measurement.postgres.integration.test.ts", import.meta.url),
    "utf8",
  );
  assert.match(integration, /locks dimensions once analysis starts or a final report exists/);
  assert.match(integration, /SET status = 'ANALYZING', final_report = NULL/);
  assert.match(integration, /SET status = 'COMPLETED', final_report = '\{"synthetic":true\}'::jsonb/);
  assert.match(integration, /SMART_CAPTURE_MEASUREMENTS_LOCKED_FOR_ANALYSIS/);
});
