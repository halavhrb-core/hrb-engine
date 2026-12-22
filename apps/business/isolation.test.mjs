import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
test("the Business entry identifies the owner only once, in its footer", () => {
  const entry = src("index.html");
  const owner = "إحدى منصات HRB Business Smart House";
  assert.equal(entry.split(owner).length, 2);
  assert.ok(entry.match(/<footer\b[^>]*>(.*?)<\/footer>/)?.[1] === owner);
  assert.match(entry, /<title>مَدار الأعمال \| HRB Business<\/title>/);
  assert.doesNotMatch(entry, /href=["'](?:\/apps\/|\.\.\/)/);
});
test("Business uses the existing authenticated and permission-scoped modules", () => {
  const nav = src("../../client/src/navigation/enterpriseNavigation.ts");
  for (const label of ["لوحة الوصول","المزارع","المنشآت والكاميرات التجارية","مركز القيادة المالي"]) {
    assert.equal(nav.split('label: "' + label + '"').length, 2);
  }
  const app = src("../../client/src/App.tsx");
  assert.match(app, /<RouteGuard moduleCode="agriculture" \/>}?>\s*<Route path="sectors\/agriculture" element=\{<Farms \/>/);
  assert.doesNotMatch(app, /path="agri"/);
  for (const component of [nav, app, src("../../client/src/pages/LandingPage.tsx")]) {
    assert.doesNotMatch(component, /(?:\/apps\/|https?:\/\/(?:office|ledger|sawti|smart-house)\.)/);
  }
});
test("Vite builds Business as the only entry", () => {
  assert.match(src("../../vite.config.ts"), /root: path.resolve\(import.meta.dirname, "apps", "business"\)/);
  assert.match(src("../../.dockerignore"), /apps\/\*\s+!apps\/business/);
});
