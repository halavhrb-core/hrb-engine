import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const model = readFileSync(new URL("../shared/siteMapModel.ts", import.meta.url), "utf8");
const router = readFileSync(new URL("../server/routers/siteOperations.ts", import.meta.url), "utf8");
const ui = readFileSync(
  new URL("../client/src/pages/locations/LocationsDashboard.tsx", import.meta.url),
  "utf8",
);
const postgres = readFileSync(
  new URL("../server/site-map.postgres.integration.test.ts", import.meta.url),
  "utf8",
);

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `missing start anchor: ${start}`);
  assert.notEqual(to, -1, `missing end anchor: ${end}`);
  return source.slice(from, to);
}

test("map measurement truth requires the persisted calibration gate", () => {
  assert.match(model, /from "\.\/measurementAccuracy"/);
  assert.match(model, /isPersistedMeasurementCalibrationValid\(/);
  assert.match(model, /sessionId: zone\.sessionId/);
  assert.match(model, /zoneId: zone\.zoneId/);
  assert.match(router, /z\.audit_report AS "auditReport"/);
  assert.match(router, /auditReport: row\.auditReport \?\? null/);
});

test("map measurement truth rejects inconsistent persisted dimensions for every source", () => {
  assert.match(model, /function hasConsistentPersistedDimensions/);
  assert.match(model, /normalizeMeasurementDimensions\(/);
  assert.match(model, /calculateRectangularAreaM2\(/);
  assert.match(model, /hasConsistentPersistedDimensions\(zone\)/);
  assert.match(postgres, /SET area_m2=55/);
  assert.match(postgres, /measurementState: "NOT_MEASURED"/);
});

test("device projection preserves nullable zone identity", () => {
  assert.match(model, /zoneId: string \| null/);
  assert.match(router, /d\.zone_id AS "zoneId"/);
  assert.match(router, /zoneId: row\.zoneId == null \? null : String\(row\.zoneId\)/);
});

test("combined map requires both locations and monitoring access", () => {
  assert.match(router, /import \{ assertEnterpriseAccess \} from "\.\.\/auth\/enterpriseAccess"/);
  assert.match(router, /const siteMapRead = sites\.use\(async \(\{ ctx, next \}\) => \{/);
  assert.match(router, /assertEnterpriseAccess\(ctx\.user, "monitoring", "monitoring"\)/);
  assert.match(router, /siteMap: siteMapRead\.query/);
});

test("site map reads one repeatable read-only PostgreSQL snapshot", () => {
  const siteMap = between(router, "siteMap: siteMapRead.query", "saveSite: sites");
  assert.match(siteMap, /return db\.transaction\(async tx =>/);
  assert.match(
    siteMap,
    /SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY/,
  );
  assert.equal(
    (siteMap.match(/await tx\.execute/g) ?? []).length,
    7,
    "isolation setup and all six projection queries must use the same transaction",
  );
  assert.doesNotMatch(siteMap, /await db\.execute/);
});

test("only exact current-session zones receive devices", () => {
  assert.match(model, /devices: devices\.filter\(device => device\.zoneId === zone\.zoneId\)/);
  assert.match(model, /currentZoneIds = new Set\(zones\.map\(zone => zone\.zoneId\)\)/);
});

test("unplaced and stale-session bindings remain visible but unmapped", () => {
  assert.match(model, /device\.zoneId == null \|\| !currentZoneIds\.has\(device\.zoneId\)/);
  assert.match(model, /unmappedDevices/);
  assert.match(model, /unmappedDeviceCount/);
});

test("mounted UI distinguishes zoned and unmapped devices", () => {
  assert.match(ui, /أجهزة هذه المنطقة/);
  assert.match(ui, /أجهزة غير موضوعة على المخطط الحالي/);
  assert.match(ui, /site\.unmappedDevices\.map/);
});

test("PostgreSQL fixture covers current, stale and absent zone bindings", () => {
  assert.match(postgres, /Synthetic camera/);
  assert.match(postgres, /Synthetic old-session camera/);
  assert.match(postgres, /Synthetic unplaced sensor/);
  assert.match(postgres, /capabilities: \["TEMPERATURE"\]/);
  assert.match(postgres, /mappedDeviceCount: 1/);
  assert.match(postgres, /unmappedDeviceCount: 2/);
});

test("the map still reports the complete site device inventory", () => {
  assert.match(model, /deviceCount: devices\.length/);
  assert.match(model, /mappedDeviceCount: devices\.length - unmappedDevices\.length/);
});

