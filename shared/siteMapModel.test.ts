import assert from "node:assert/strict";
import test from "node:test";
import { calculateMeasurementAccuracy } from "./measurementAccuracy.ts";
import { buildLocalSiteMaps, type SiteMapInput } from "./siteMapModel.ts";

function fixture(): SiteMapInput {
  return {
    sites: [{ id: 1, code: "A", name: "موقع أ", address: null, profile: null }],
    sessions: [{ siteId: 1, sessionId: "old", title: "قديم", status: "DONE", readinessPercent: 100, updatedAt: "2026-01-01" }, { siteId: 1, sessionId: "new", title: "حديث", status: "IN_PROGRESS", readinessPercent: 70, updatedAt: "2026-01-02" }],
    zones: [
      { sessionId: "old", zoneId: "old-zone", floorNo: 0, nameAr: "قديمة", zoneType: "room", areaM2: 99, measurementSource: "TAPE", measurementConfirmed: true, coveragePercent: 100, auditStatus: "PASS" },
      { sessionId: "new", zoneId: "z1", floorNo: 0, nameAr: "الإنتاج", zoneType: "production", lengthM: 4, widthM: 3, heightM: 2.5, areaM2: 12, measurementSource: "LASER", measurementConfirmed: true, coveragePercent: 100, auditStatus: "PASS" },
      { sessionId: "new", zoneId: "z2", floorNo: 1, nameAr: "المخزن", zoneType: "warehouse", areaM2: null, estimatedAreaM2: 8, measurementSource: null, measurementConfirmed: false, coveragePercent: 40, auditStatus: "NOT_RUN" },
      { sessionId: "new", zoneId: "z3", floorNo: 1, nameAr: "مخفي", zoneType: "room", areaM2: null, measurementSource: null, measurementConfirmed: false, coveragePercent: 0, auditStatus: "NOT_RUN" },
    ],
    accessPoints: [{ sessionId: "new", zoneId: "z1", taskId: "a1", labelAr: "مدخل", status: "CAPTURED", qualityStatus: "ACCEPTED" }],
    cameraFindings: [{ sessionId: "new", zoneId: "z2", findingId: "f1", findingType: "BLIND_SPOT", labelAr: "زاوية", riskLevel: "HIGH", confidence: 0.8 }],
    devices: [
      { siteId: 1, zoneId: "z1", id: "d1", name: "كاميرا 1", deviceType: "IP_CAMERA", connectionMethod: "ONVIF", status: "VERIFIED" },
      { siteId: 1, zoneId: null, id: "d2", name: "جهاز غير موضوع", deviceType: "SENSOR", connectionMethod: "EDGE", status: "UNKNOWN" },
      { siteId: 1, zoneId: "old-zone", id: "d3", name: "ربط جلسة قديمة", deviceType: "IP_CAMERA", connectionMethod: "ONVIF", status: "STALE" },
    ],
  };
}

test("selects the latest site session without mixing older spatial evidence", () => {
  const map = buildLocalSiteMaps(fixture())[0];
  assert.equal(map.session?.sessionId, "new");
  assert.equal(map.summary.zoneCount, 3);
  assert.equal(map.floors.some(floor => floor.zones.some(zone => zone.zoneId === "old-zone")), false);
});

test("keeps measured, estimated and not-measured states distinct", () => {
  const map = buildLocalSiteMaps(fixture())[0];
  assert.deepEqual(
    map.floors.flatMap(floor => floor.zones).map(zone => zone.measurementState),
    ["MEASURED", "ESTIMATED", "NOT_MEASURED"],
  );
  assert.equal(map.summary.measuredZones, 1);
  assert.equal(map.summary.estimatedZones, 1);
  assert.equal(map.summary.notMeasuredZones, 1);
});

test("does not claim a confirmed non-sensor measurement with inconsistent dimensions", () => {
  const data = fixture();
  const zone = data.zones.find(candidate => candidate.zoneId === "z1")!;
  zone.areaM2 = 999;
  const projected = buildLocalSiteMaps(data)[0].floors[0].zones[0];
  assert.equal(projected.measurementState, "NOT_MEASURED");
  assert.equal(projected.areaM2, null);
});

test("does not claim an AR or LiDAR measurement without a scope-bound calibration", () => {
  const data = fixture();
  const zone = data.zones.find(candidate => candidate.zoneId === "z1")!;
  zone.measurementSource = "AR";
  zone.lengthM = 4;
  zone.widthM = 3;
  zone.heightM = 2.5;
  assert.equal(
    buildLocalSiteMaps(data)[0].floors[0].zones[0].measurementState,
    "NOT_MEASURED",
  );

  zone.auditReport = {
    measurementCalibration: {
      source: "AR",
      unit: "m",
      sessionId: zone.sessionId,
      zoneId: zone.zoneId,
      dimensions: {
        lengthM: zone.lengthM,
        widthM: zone.widthM,
        heightM: zone.heightM,
        areaM2: zone.areaM2,
      },
      ...calculateMeasurementAccuracy(2, 2.04),
    },
  };
  assert.equal(
    buildLocalSiteMaps(data)[0].floors[0].zones[0].measurementState,
    "MEASURED",
  );

  zone.areaM2 = 15;
  assert.equal(
    buildLocalSiteMaps(data)[0].floors[0].zones[0].measurementState,
    "NOT_MEASURED",
  );
  zone.areaM2 = 12;

  zone.auditReport = {
    ...zone.auditReport,
    measurementCalibration: {
      ...(zone.auditReport as { measurementCalibration: Record<string, unknown> })
        .measurementCalibration,
      zoneId: "copied-zone",
    },
  };
  assert.equal(
    buildLocalSiteMaps(data)[0].floors[0].zones[0].measurementState,
    "NOT_MEASURED",
  );
});

test("reports visibility, access evidence, devices and blind spots from bounded records", () => {
  const map = buildLocalSiteMaps(fixture())[0];
  assert.equal(map.summary.verifiedVisibleZones, 1);
  assert.equal(map.summary.partialVisibleZones, 1);
  assert.equal(map.summary.notVisibleZones, 1);
  assert.equal(map.summary.accessPointCount, 1);
  assert.equal(map.summary.blindSpotCount, 1);
  assert.equal(map.summary.deviceCount, 3);
  assert.equal(map.summary.mappedDeviceCount, 1);
  assert.equal(map.summary.unmappedDeviceCount, 2);
  assert.equal(map.floors[0].zones[0].accessPoints[0].evidenceState, "VERIFIED");
});

test("places devices only on exact zones from the current session", () => {
  const map = buildLocalSiteMaps(fixture())[0];
  const zones = map.floors.flatMap(floor => floor.zones);
  assert.deepEqual(zones.find(zone => zone.zoneId === "z1")?.devices.map(device => device.id), ["d1"]);
  assert.deepEqual(zones.find(zone => zone.zoneId === "z2")?.devices, []);
  assert.deepEqual(map.unmappedDevices.map(device => device.id), ["d2", "d3"]);
});

test("does not invent a map when a site has no capture session", () => {
  const data = fixture();
  data.sites.push({ id: 2, code: "B", name: "موقع ب", address: null, profile: null });
  const empty = buildLocalSiteMaps(data)[1];
  assert.equal(empty.session, null);
  assert.deepEqual(empty.floors, []);
  assert.equal(empty.summary.zoneCount, 0);
});



