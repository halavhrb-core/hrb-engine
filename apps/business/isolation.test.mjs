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
  for (const label of ["لوحة الوصول","الإنتاج","المنشآت والكاميرات التجارية","المخزون والأصناف","المبيعات ونقاط البيع","المستودعات والمرافق"]) {
    assert.equal(nav.split('label: "' + label + '"').length, 2);
  }
  const app = src("../../client/src/App.tsx");
  for (const [grant, path] of [
    ["manufacturing", "sectors/manufacturing"],
    ["locations", "locations/warehouses"],
    ["monitoring", "monitoring/cameras"],
    ["inventory", "inventory/items"],
    ["retail", "retail"],
    ["integrations", "integrations"],
  ]) {
    const guard = '<Route element={<RouteGuard moduleCode="' + grant + '" />}>';
    assert.ok(app.split(guard).slice(1).some(section =>
      section.split("</Route>")[0].includes('path="' + path + '"')
    ), "missing guard: " + path);
  }
  assert.match(app, /trpc\.auth\.me\.useQuery/);
});
test("Business has no Farms entry, aliases, product menus or sibling imports", () => {
  for (const file of [
    "App.tsx", "navigation/enterpriseNavigation.ts", "components/Layout.tsx",
    "pages/LandingPage.tsx", "pages/SectorHub.tsx", "pages/SubscriberDashboard.tsx",
    "pages/admin/AdminDashboard.tsx",
  ]) {
    const component = src("../../client/src/" + file);
    assert.doesNotMatch(component, /sectors\/agriculture|locations\/farms|path="agri"|المزارع|حَصاد|<Farms\b/i, file);
    assert.doesNotMatch(component, /(?:\/apps\/|\/platforms\/|(?:office|ledger|sawti|house|smart-house|farm)\.hrb\.it\.com)/i, file);
  }
  const capture = src("../../client/src/pages/SmartCapturePage.tsx");
  assert.doesNotMatch(capture, /value(?:: |=)"(?:home|farm|field)"/);
});
test("Vite builds Business as the only entry", () => {
  assert.match(src("../../vite.config.ts"), /root: path.resolve\(import.meta.dirname, "apps", "business"\)/);
  assert.match(src("../../.dockerignore"), /apps\/\*\s+!apps\/business/);
});
