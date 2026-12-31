import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertBusinessContext } from "./scope.mjs";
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
    ["retail", "retail/pos"],
    ["hr", "hr/employees"],
    ["accounting", "accounting/journal-entries"],
    ["logistics", "logistics/tracking"],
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

test("Business verifies the built scope and origin before loading any client code", () => {
  const entry = src("main.ts");
  assert.match(src("index.html"), /<meta name="hrb-app-scope" content="business">/);
  assert.match(entry, /assertBusinessContext\(import\.meta\.env\.VITE_HRB_APP_SCOPE, import\.meta\.env\.DEV, window\);\s*void import\("@\/main"\)/);
  assert.doesNotMatch(entry, /import\s+["']@\/main/);
  const check = (url, scope, markers = ["business"], dev = false, native = false) => {
    assertBusinessContext(scope, dev, {
      location: new URL(url),
      __HRB_NATIVE_SHELL__: native,
      document: {
        querySelectorAll: (selector) => {
          assert.equal(selector, 'meta[name="hrb-app-scope"]');
          return markers.map(content => ({ content }));
        },
        body: { replaceChildren: () => {} },
      },
    });
  };
  const origin = "https://hrb.it.com";
  const closed = /scope mismatch/;
  check(origin + "/retail/pos", "business");
  for (const other of ["farm", "house", "sawti", "ledger", "office"]) {
    assert.throws(() => check("https://" + other + ".hrb.it.com/?scope=business", "business"), closed);
    assert.throws(() => check(origin, other), closed);
    assert.throws(() => check(origin, "business", [other]), closed);
  }
  for (const markers of [[], ["business", "business"]]) {
    assert.throws(() => check(origin, "business", markers), closed);
  }
  for (const wrong of ["http://hrb.it.com", origin + ".invalid", origin + ":8443", "http://localhost", "capacitor://localhost"]) {
    assert.throws(() => check(wrong, "business"), closed);
  }
  assert.throws(() => check(origin, undefined), closed);
  check("http://127.0.0.1:5173", "business", undefined, true);
  check("capacitor://localhost", "business", undefined, false, true);
});

test("direct Business build rejects incorrect or absent scope before bundling", () => {
  for (const scope of [undefined, "", "farm", "BUSINESS", "*"]) {
    const env = { ...process.env };
    if (scope === undefined) delete env.VITE_HRB_APP_SCOPE;
    else env.VITE_HRB_APP_SCOPE = scope;
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("build.mjs", import.meta.url))], { env, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Expected VITE_HRB_APP_SCOPE=business/);
  }
});
test("the commercial UI must not expose separate product tools or build their chunks", () => {
  for (const name of ["components/ActivationForm","components/GuestAgentGuide","components/SectorIntegrationReadiness","pages/admin/ReadinessPage","pages/admin/AgentConsole","pages/crm/CRMDashboard"]) {
    assert.doesNotMatch(src("../../client/src/"+name+".tsx"), /مزرعة|المزارع|الخدمات المكتبية|GovernmentServicesPanel|المكاتب والخدمات/);
  }
  const vite = src("../../vite.config.ts");
  for (const name of ["Farms","GovernmentServicesPanel","OfficeReadinessPanel","ResidentInvestmentReadiness"]) assert.ok(vite.includes(name));
});
