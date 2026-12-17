import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const router = readFileSync(
  new URL("../server/routers/smartCaptureSpatial.ts", import.meta.url),
  "utf8",
);
const siteMapModel = readFileSync(
  new URL("../shared/siteMapModel.ts", import.meta.url),
  "utf8",
);
const siteOperations = readFileSync(
  new URL("../server/routers/siteOperations.ts", import.meta.url),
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

test("readiness requires valid persisted calibration for sensor measurements", () => {
  const refresh = between("async function refreshReadiness", "async function zoneImages");
  assert.match(refresh, /session_id, zone_id, indoor/);
  assert.match(refresh, /measurement_source, audit_report/);
  assert.match(refresh, /length_m, width_m, height_m, area_m2/);
  assert.match(refresh, /isPersistedMeasurementCalibrationValid\(/);
  assert.match(refresh, /sessionId: String\(row\.session_id\)/);
  assert.match(refresh, /zoneId: String\(row\.zone_id\)/);
  assert.match(refresh, /dimensions:/);
  assert.match(refresh, /areaM2: Number\(row\.area_m2\)/);
  assert.ok(
    refresh.indexOf("isPersistedMeasurementCalibrationValid(") <
      refresh.indexOf("const measurementPercent"),
    "calibration validity must affect completion before the percentage is calculated",
  );
});

test("sensor calibration receipt is bound to the submitted session and zone", () => {
  const save = between("saveMeasurements:", "beginMultipartTask:");
  assert.match(save, /sessionId: input\.sessionId\.toLowerCase\(\)/);
  assert.match(save, /zoneId: input\.zoneId\.toLowerCase\(\)/);
  assert.match(save, /dimensions: persistedDimensions/);
  assert.ok(
    save.indexOf("sessionId: input.sessionId.toLowerCase()") <
      save.indexOf("UPDATE smart_capture_zones"),
    "scope binding must be created before persistence",
  );
});

test("site-map truth consumes the exact persisted measurement dimensions", () => {
  assert.match(siteMapModel, /dimensions:\s*\{/);
  assert.match(siteMapModel, /lengthM: Number\(zone\.lengthM\)/);
  assert.match(siteMapModel, /areaM2: Number\(zone\.areaM2\)/);
  assert.match(siteOperations, /z\.length_m AS "lengthM"/);
  assert.match(siteOperations, /z\.width_m AS "widthM"/);
  assert.match(siteOperations, /z\.height_m AS "heightM"/);
  assert.match(siteOperations, /lengthM: row\.lengthM == null \? null : Number\(row\.lengthM\)/);
});

test("measurement update serializes on the session before changing a zone", () => {
  const save = between("saveMeasurements:", "beginMultipartTask:");
  const lock = save.indexOf("FOR UPDATE OF s");
  const update = save.indexOf("UPDATE smart_capture_zones");
  assert.match(save, /db\.transaction\(async tx/);
  assert.ok(lock >= 0, "session row lock is missing");
  assert.ok(update > lock, "zone update must follow the session row lock");
  assert.match(save, /current\.status === "ANALYZING"/);
  assert.match(save, /current\.status === "COMPLETED"/);
  assert.match(save, /current\.final_report != null/);
  assert.match(save, /RETURNING zone_id/);
});

test("failed measurement compare-and-set is explicit", () => {
  const save = between("saveMeasurements:", "beginMultipartTask:");
  assert.match(save, /if \(!updated\?\.rows\[0\]\)/);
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
  assert.match(finalize, /status NOT IN \('ANALYZING', 'COMPLETED'\)/);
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
  assert.match(integration, /SET status = 'COMPLETED', final_report = NULL/);
  assert.match(integration, /SET status = 'READY_FOR_ANALYSIS', final_report = '\{"synthetic":true\}'::jsonb/);
  assert.match(integration, /SMART_CAPTURE_MEASUREMENTS_LOCKED_FOR_ANALYSIS/);
});

