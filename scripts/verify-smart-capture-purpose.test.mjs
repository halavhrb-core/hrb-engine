import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = relativePath => readFileSync(path.join(root, relativePath), "utf8");

const app = read("client/src/App.tsx");
const page = read("client/src/pages/SmartCapturePage.tsx");
const router = read("server/routers/smartCapture.ts");
const pkg = JSON.parse(read("package.json"));

test("the mounted smart-capture route is the site-imaging page", () => {
  assert.match(app, /import\("\.\/pages\/SmartCapturePage"\)/);
  assert.match(app, /path="smart-capture" element=\{<SmartCapturePage \/>\}/);
  assert.match(page, />تصوير الموقع الذكي<\/h1>/);
});

test("the customer-facing action no longer implies a QR or barcode reader", () => {
  assert.match(page, /فتح الكاميرا لتصوير الموقع/);
  assert.match(page, /ليس لقراءة QR أو الباركود/);
  assert.doesNotMatch(page, /فتح الكاميرا للمسح الذكي/);
});

test("the mounted path captures image files and starts a persisted capture session", () => {
  assert.match(page, /captureNativePhotoFile/);
  assert.match(page, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(page, /beginCapture\(selectedPhoto/);
  assert.match(page, /trpc\.smartCapture\.start\.useMutation/);
});

test("installed QR packages are not misrepresented as a mounted QR implementation", () => {
  assert.equal(pkg.dependencies.jsqr, "1.4.0");
  assert.ok(pkg.dependencies.qrcode);
  assert.doesNotMatch(page, /from\s+["'](?:jsqr|qrcode)["']/i);
  assert.doesNotMatch(router, /from\s+["'](?:jsqr|qrcode)["']/i);
});

test("session create/read/upload/confirm/analyze remain behind admitted tenant scope", () => {
  for (const procedure of ["start", "get", "presign", "confirm", "analyze"]) {
    assert.match(router, new RegExp(procedure + ":\\s*admittedTenantProcedure"));
  }
  const predicates = router.match(/tenant_id\s*=\s*\$\{ctx\.tenantId\}/g) ?? [];
  assert.ok(predicates.length >= 8, "expected tenant predicates on smart-capture data paths");
});

test("site ownership and object storage are bound to the authenticated tenant", () => {
  assert.match(router, /FROM branches WHERE tenant_id=\$\{ctx\.tenantId\} AND id=\$\{input\.siteId\}/);
  assert.match(router, /`tenants\/\$\{ctx\.tenantId\}\/smart-capture\/`/);
  assert.match(router, /SMART_CAPTURE_INVALID_STORAGE_KEY/);
  assert.match(router, /SMART_CAPTURE_STORAGE_KEY_MISMATCH/);
});
