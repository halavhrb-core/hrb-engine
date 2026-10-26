import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const social = readFileSync("shared/social-adapters.ts", "utf8");
const dashboard = readFileSync("client/src/pages/integrations/IntegrationsDashboard.tsx", "utf8");
const setup = readFileSync("client/src/components/CustomerConnectionSetup.tsx", "utf8");
const router = readFileSync("server/routers/integrations.ts", "utf8");
const saveCredentialStart = router.indexOf('  saveCredential:');
const saveCredentialEnd = router.indexOf('  verifyConnection:', saveCredentialStart);
assert.ok(saveCredentialStart >= 0 && saveCredentialEnd > saveCredentialStart);
const saveCredential = router.slice(saveCredentialStart, saveCredentialEnd);

test("keeps four social adapters independent", () => {
  for (const id of ["instagram", "tiktok", "snapchat", "telegram"])
    assert.match(social, new RegExp('id: "' + id + '"'));
});

test("keeps publishing draft-only for every adapter", () => {
  assert.equal((social.match(/publishingMode: "DRAFT_ONLY"/g) ?? []).length, 4);
  assert.match(social, /canPublish: false as const/);
});

test("does not claim portal callbacks or identities", () => {
  assert.equal((social.match(/callbackRoute: null/g) ?? []).length, 4);
  assert.equal((social.match(/accountIdentityProbe: "NOT_IMPLEMENTED"/g) ?? []).length, 4);
});

test("uses only Telegram read-only getMe identity verification", () => {
  assert.match(social, /accountIdentityProbe: "TELEGRAM_GET_ME"/);
  assert.match(setup, /قراءة getMe فقط؛ لا يرسل رسالة/);
});

test("records provider portal handoff instead of treating direct links as connection", () => {
  assert.match(dashboard, /adapter\.connectionMode !== "SERVER_CONFIGURATION"/);
  assert.match(dashboard, /فتح الخدمة فقط — ليس ربطًا/);
  assert.match(dashboard, /callback وقراءة هوية وصلاحيات متحققة/);
});

test("blocks false connected labels when social proof is absent", () => {
  assert.match(dashboard, /!socialState\.canClaimConnected/);
  assert.match(dashboard, /status = "AWAITING_AUTHORIZATION"/);
});

test("disconnect deletes local secrets within tenant scope", () => {
  assert.match(router, /disconnectSocial:/);
  assert.match(router, /tenant_id=\$\{tenantId\}/);
  assert.match(router, /- 'encryptedCredential' - 'credentialProvider' - 'providerIdentity'/);
});

test("disconnect does not claim provider revocation or outbound traffic", () => {
  assert.match(router, /providerRevocationVerified":false/);
  assert.match(router, /"outboundMessages":0/);
});

test("a completed disconnect invalidates an in-flight social credential save", () => {
  assert.match(social, /canCommitSocialCredential/);
  assert.match(social, /=== "AWAITING_AUTHORIZATION"/);
  assert.match(saveCredential, /SELECT id,status FROM integration_registry/);
  assert.match(saveCredential, /FOR UPDATE/);
  assert.match(saveCredential, /getSocialAdapter\(entry\.id\) && !canCommitSocialCredential\(existing\?\.status\)/);
  assert.match(saveCredential, /throw new TRPCError\(\{\s*code:"CONFLICT"/);
  assert.ok(
    saveCredential.indexOf("canCommitSocialCredential") <
      saveCredential.indexOf("encryptedCredential:encrypted"),
    "the durable social state gate must run before credential persistence",
  );
});

test("verification reports stale authorization when its conditional update loses", () => {
  assert.match(router, /config->>'encryptedCredential'=\$\{row\.encrypted\} RETURNING id/);
  assert.match(router, /finalizeCredentialVerification\(proof, persisted\.length === 1\)/);
  assert.match(social, /code: "STALE_AUTHORIZATION" as const/);
});

