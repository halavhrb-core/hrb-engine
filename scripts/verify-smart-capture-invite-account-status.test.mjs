import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const store = readFileSync(
  new URL("../server/smartCaptureInviteStore.ts", import.meta.url),
  "utf8",
);
const integration = readFileSync(
  new URL("../server/smart-capture-invite.postgres.integration.test.ts", import.meta.url),
  "utf8",
);

test("invite issuance locks an explicitly active stored issuer account", () => {
  assert.match(
    store,
    /WHERE issuer\.id = \$\{input\.userId\}[\s\S]*?AND issuer\.role = 'admin'[\s\S]*?AND issuer\.status = 'active'[\s\S]*?FOR SHARE OF issuer, membership/,
  );
});

test("invite redemption requires an explicitly active stored redeemer account", () => {
  assert.match(
    store,
    /WHERE redeemer\.id = \$\{input\.userId\}[\s\S]*?AND redeemer\.status = 'active'/,
  );
});

test("PostgreSQL acceptance covers disabled users with active memberships", () => {
  assert.match(integration, /disabledOpenId/);
  assert.match(integration, /'disabled'/);
  assert.match(
    integration,
    /rejects a disabled redeeming account even when its tenant membership is active/,
  );
  assert.match(
    integration,
    /rejects a disabled issuer even when its elevated tenant membership is active/,
  );
});
