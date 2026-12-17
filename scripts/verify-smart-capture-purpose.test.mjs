import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = relativePath => readFileSync(path.join(root, relativePath), "utf8");

const app = read("client/src/App.tsx");
const page = read("client/src/pages/SmartCapturePage.tsx");
const router = read("server/routers/smartCapture.ts");
const store = read("server/smartCaptureInviteStore.ts");
const migration = read("drizzle/0073_smart_capture_qr_invites.sql");
const integration = read("server/smart-capture-invite.postgres.integration.test.ts");
const inviteUrl = read("client/src/lib/smartCaptureInviteUrl.ts");
const inviteUrlTest = read("scripts/verify-smart-capture-invite-url.test.mjs");
const workflow = read(".github/workflows/hrb-canonical-ci.yml");
const deploy = read("scripts/deploy-canonical-safe.sh");
const schemaGate = read("scripts/assert-latest-canonical-schema.sh");
const pkg = JSON.parse(read("package.json"));

test("the mounted smart-capture route remains the site-imaging page", () => {
  assert.match(app, /import\("\.\/pages\/SmartCapturePage"\)/);
  assert.match(app, /path="smart-capture" element=\{<SmartCapturePage \/>\}/);
  assert.match(page, />تصوير الموقع الذكي<\/h1>/);
});

test("the site camera is not misrepresented as an in-page QR scanner", () => {
  assert.match(page, /فتح الكاميرا لتصوير الموقع/);
  assert.match(page, /كاميرا التصوير هنا لا تقرأ QR أو الباركود/);
  assert.doesNotMatch(page, /فتح الكاميرا للمسح الذكي/);
});

test("the mounted path captures image files and starts a persisted capture session", () => {
  assert.match(page, /captureNativePhotoFile/);
  assert.match(page, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(page, /beginCapture\(selectedPhoto/);
  assert.match(page, /trpc\.smartCapture\.start\.useMutation/);
});

test("the owner UI renders a real QR invitation and redeems it on the same mounted path", () => {
  assert.equal(pkg.dependencies.qrcode, "^1.5.4");
  assert.match(page, /import \* as QRCode from "qrcode"/);
  assert.match(page, /QRCode\.toDataURL\(absoluteUrl/);
  assert.match(page, /trpc\.smartCapture\.issueInvite\.useMutation/);
  assert.match(page, /trpc\.smartCapture\.redeemInvite\.useMutation/);
  assert.ok(router.includes("qrPath: `/smart-capture#invite="));
  assert.equal(router.includes("smart-capture?invite="), false);
  assert.match(page, /extractAndScrubSmartCaptureInviteUrl\(window\.location\.href\)/);
  assert.match(page, /window\.history\.replaceState\(null, "", inviteUrl\.cleanPath\)/);
  assert.match(page, /صالحة 15 دقيقة ولمرة واحدة/);
  assert.ok(
    page.indexOf("window.history.replaceState") <
      page.indexOf("redeemInvite.mutateAsync"),
    "the bearer must be scrubbed before redemption starts",
  );
  assert.match(inviteUrl, /fragmentParams\?\.get\("invite"\)/);
  assert.match(inviteUrl, /url\.searchParams\.delete\("invite"\)/);
  assert.match(inviteUrlTest, /new fragment invites never enter the HTTP request target/);
  assert.match(inviteUrlTest, /legacy query invites are accepted once and scrubbed before redemption/);
});

test("invitation issue and redemption remain admitted, tenant-bound and admin-issued", () => {
  assert.match(router, /issueInvite: admittedTenantProcedure/);
  assert.match(router, /redeemInvite: admittedTenantProcedure/);
  assert.match(router, /revokeInvite: admittedTenantProcedure/);
  assert.match(router, /SMART_CAPTURE_INVITE_ADMIN_REQUIRED/);
  assert.match(router, /!isTenantAdminRole\(ctx\.user\.tenantRole\)/);
  assert.match(router, /tenant_id = \$\{ctx\.tenantId\}/);
  assert.match(router, /status <> 'COMPLETED'/);
  assert.match(router, /randomBytes\(32\)\.toString\("base64url"\)/);
  assert.match(router, /expiresInMinutes: z\.number\(\)\.int\(\)\.min\(5\)\.max\(60\)/);
});

test("invite issue and revocation lock the current elevated membership in PostgreSQL", () => {
  assert.match(store, /export async function lockActiveSmartCaptureInviteIssuer/);
  assert.match(store, /issuer\.role = 'admin'/);
  assert.match(store, /membership\.status = 'active'/);
  assert.match(store, /lower\(btrim\(membership\.tenant_role\)\) IN/);
  assert.match(store, /FOR SHARE OF issuer, membership/);
  const issuerLocks = router.match(/lockActiveSmartCaptureInviteIssuer\(tx/g) ?? [];
  assert.equal(issuerLocks.length, 2, "expected transaction locks for issue and revoke");
  assert.match(integration, /locks an active elevated tenant issuer and rejects an ordinary member/);
});

test("bearer tokens are hashed and consumed once by one atomic SQL update", () => {
  assert.match(store, /createHash\("sha256"\)/);
  assert.match(store, /UPDATE smart_capture_invites AS invite/);
  assert.match(store, /invite\.redeemed_at IS NULL/);
  assert.match(store, /invite\.revoked_at IS NULL/);
  assert.match(store, /invite\.expires_at > now\(\)/);
  assert.match(store, /session\.tenant_id = invite\.tenant_id/);
  assert.match(store, /FROM users AS redeemer/);
  assert.match(store, /JOIN tenant_memberships AS membership/);
  assert.match(store, /membership\.user_open_id = redeemer\.openid/);
  assert.match(store, /membership\.tenant_id = invite\.tenant_id/);
  assert.match(store, /membership\.status = 'active'/);
  assert.match(store, /WHERE redeemer\.id = \$\{input\.userId\}/);
  assert.match(integration, /allows exactly one winner/);
  assert.match(integration, /rejects expired tokens/);
  assert.match(integration, /does not reveal or redeem an invite across tenants/);
  assert.match(integration, /rejects a redeeming user whose tenant membership is revoked/);
  assert.doesNotMatch(store, /INSERT INTO smart_capture_invites/);
});

test("the database enforces tenant/session binding and terminal-state invariants", () => {
  assert.match(migration, /FOREIGN KEY \(tenant_id, session_id\)/);
  assert.match(migration, /REFERENCES smart_capture_sessions\(tenant_id, session_id\)/);
  assert.match(migration, /CHECK \(expires_at > created_at\)/);
  assert.match(migration, /smart_capture_invites_terminal_state_ck/);
  assert.match(migration, /NOT \(redeemed_at IS NOT NULL AND revoked_at IS NOT NULL\)/);
});

test("session create/read/upload/confirm/analyze remain behind admitted tenant scope", () => {
  for (const procedure of ["start", "get", "presign", "confirm", "analyze"]) {
    assert.match(router, new RegExp(procedure + ":\\s*admittedTenantProcedure"));
  }
  const predicates = router.match(/tenant_id\s*=\s*\$\{ctx\.tenantId\}/g) ?? [];
  assert.ok(predicates.length >= 11, "expected tenant predicates on capture and invite data paths");
});

test("site ownership and object storage remain bound to the authenticated tenant", () => {
  assert.match(router, /FROM branches WHERE tenant_id=\$\{ctx\.tenantId\} AND id=\$\{input\.siteId\}/);
  assert.match(router, /`tenants\/\$\{ctx\.tenantId\}\/smart-capture\/`/);
  assert.match(router, /SMART_CAPTURE_INVALID_STORAGE_KEY/);
  assert.match(router, /SMART_CAPTURE_STORAGE_KEY_MISMATCH/);
});

test("canonical CI and guarded deployment include the QR migration and PostgreSQL test", () => {
  assert.match(workflow, /smart-capture-invite\.postgres\.integration\.test\.ts/);
  assert.match(deploy, /drizzle\/0073_smart_capture_qr_invites\.sql/);
  assert.match(schemaGate, /SMART_CAPTURE_INVITE_TABLE/);
  const schemaVersion = schemaGate.match(/LATEST_SCHEMA_THROUGH=(\d{4})(?!\d)/);
  assert.ok(schemaVersion, "expected a latest-schema version marker");
  assert.ok(Number(schemaVersion[1]) >= 73, "expected canonical schema 0073 or newer");
});
