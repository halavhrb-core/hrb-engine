import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const router = readFileSync(
  new URL("../server/routers/siteOperations.ts", import.meta.url),
  "utf8",
);
const postgres = readFileSync(
  new URL("../server/device-inventory.postgres.integration.test.ts", import.meta.url),
  "utf8",
);
const ui = readFileSync(
  new URL("../client/src/pages/monitoring/Cameras.tsx", import.meta.url),
  "utf8",
);
const workflow = readFileSync(
  new URL("../.github/workflows/hrb-canonical-ci.yml", import.meta.url),
  "utf8",
);

test("all site-map and inventory latest-session queries use the same deterministic ordering", () => {
  const order = /ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC/g;
  assert.equal([...router.matchAll(order)].length, 5);
});

test("device registration accepts zones only from the current site session", () => {
  assert.match(router, /AND s\.session_id = \(\s*SELECT latest\.session_id/);
  assert.match(router, /latest\.tenant_id=\$\{ctx\.tenantId\}/);
  assert.match(router, /latest\.branch_id=\$\{input\.siteId\}/);
  assert.match(
    router,
    /ORDER BY latest\.updated_at DESC, latest\.created_at DESC, latest\.session_id DESC/,
  );
});

test("inventory exposes historical placement as stale without a current zone name", () => {
  assert.match(router, /WHEN d\.zone_id IS NULL THEN 'UNMAPPED'/);
  assert.match(router, /WHEN z\.zone_id IS NOT NULL THEN 'CURRENT'/);
  assert.match(router, /ELSE 'STALE'/);
  assert.match(router, /AS "zoneBindingStatus"/);
  assert.match(
    router,
    /z\.zone_id=d\.zone_id AND z\.session_id=l\.session_id/,
  );
  assert.match(postgres, /zoneName: null,\s*zoneBindingStatus: "STALE"/);
  assert.match(postgres, /zoneName: "منطقة حالية",\s*zoneBindingStatus: "CURRENT"/);
});

test("mounted inventory labels stale placement for operator repair", () => {
  assert.match(ui, /d\.zoneBindingStatus === "STALE"/);
  assert.match(ui, /ربط تاريخي — يحتاج إعادة ربط/);
});

test("mounted UI offers only zones returned by the latest-session map", () => {
  assert.match(ui, /const selectedZones =\s*siteMaps\.data/);
  assert.match(ui, /\.floors\.flatMap\(floor => floor\.zones\)/);
  assert.match(ui, /value=\{zone\.zoneId\}/);
});

test("PostgreSQL fixture rejects historical and accepts current zone registration", () => {
  assert.match(postgres, /rejects new registration in a historical same-site zone/);
  assert.match(postgres, /zoneId: historicalZone/);
  assert.match(postgres, /rejects\.toMatchObject\(\{ code: "NOT_FOUND" \}\)/);
  assert.match(postgres, /zoneId: currentZone/);
  assert.match(postgres, /expect\(currentDevice\)\.toMatchObject\(\{ protocolStatus: "UNVERIFIED" \}\)/);
});

test("Canonical CI runs the current-zone registration contract", () => {
  assert.match(
    workflow,
    /node --test scripts\/verify-device-current-zone-registration\.test\.mjs/,
  );
});

test("mounted inventory fails closed for expired, invalid or future verification timestamps", () => {
  assert.match(
    router,
    /d\.protocol_verified_at >= now\(\)-interval '24 hours'/,
  );
  assert.match(
    router,
    /d\.protocol_verified_at <= now\(\)\+interval '5 minutes'/,
  );
  assert.match(postgres, /now\(\)-interval '24 hours 1 second'/);
  assert.match(postgres, /protocolStatus: "UNVERIFIED"/);
  assert.match(postgres, /capabilitiesVerified: false/);
  assert.match(router, /AS "capabilitiesVerified"/);
  assert.match(router, /capabilitiesVerified: boolean/);
  assert.match(ui, /d\.capabilitiesVerified/);
  assert.match(ui, /فحص موصل متحقق/);
  assert.match(ui, /فحص غير موثق/);
});
