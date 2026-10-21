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

test("all site-map latest-session queries use the same deterministic ordering", () => {
  const order = /ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC/g;
  assert.equal([...router.matchAll(order)].length, 4);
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
  assert.match(postgres, /resolves\.toMatchObject\(\{ protocolStatus: "UNVERIFIED" \}\)/);
});

test("Canonical CI runs the current-zone registration contract", () => {
  assert.match(
    workflow,
    /node --test scripts\/verify-device-current-zone-registration\.test\.mjs/,
  );
});
