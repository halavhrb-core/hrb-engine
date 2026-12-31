import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { DEVELOPMENT_SERVICES, getDevelopmentService } from "../../server/services/developmentServices.ts";

const root = new URL("../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const stores = JSON.parse(read("platforms/madar_stores/platform.json"));

test("the owner inventory groups the neighborhood market under Madar Stores", () => {
  const parent = getDevelopmentService("madar-stores");
  const market = getDevelopmentService("madar-stores-neighborhood");
  assert.equal(parent.labelAr, stores.name_ar);
  assert.equal(market.labelAr, "سوق الحي");
  assert.equal(getDevelopmentService(market.parentId), parent);
  for (const item of [parent, market]) {
    assert.equal(DEVELOPMENT_SERVICES.filter(s => s.id === item.id).length, 1);
    assert.equal(item.moduleKey, stores.platform_key);
    assert.equal(item.priority, "P0");
    assert.equal(item.status, "PLANNED");
    assert.equal(item.customerVisible, false);
    assert.equal(item.customerExecutable, false);
  }
});

test("the draft grants no public routes or tenant data and keeps channels optional", () => {
  assert.equal(stores.status, "draft");
  assert.equal(stores.tenant_seed_policy, "structure_only");
  for (const route of stores.routes) {
    assert.equal(route.customer_visible, false);
    assert.ok(stores.permissions.includes(route.permission));
    assert.ok(route.permission.startsWith(stores.platform_key + ":"));
  }
  for (const channel of ["salla", "zid", "shipping", "payment", "delivery"]) {
    assert.ok(stores.optional_connectors.includes(channel));
    assert.ok(!stores.core_dependencies.includes(channel));
  }
  for (const dependency of ["tenant", "access", "inventory", "accounting", "audit"]) {
    assert.ok(stores.core_dependencies.includes(dependency));
  }
});

test("Madar Stores has distinct routes and consumes events declared by other modules", () => {
  const others = readdirSync(new URL("platforms/", root))
    .filter(key => key !== "madar_stores")
    .map(key => `platforms/${key}/platform.json`)
    .filter(path => existsSync(new URL(path, root)))
    .map(path => JSON.parse(read(path)));
  const paths = new Set(others.flatMap(mod => mod.routes.map(route => route.path)));
  const events = new Set(others.flatMap(mod => mod.events_published ?? []));
  for (const {path} of stores.routes) {
    assert.ok(!paths.has(path), path);
    paths.add(path);
  }
  for (const event of stores.events_consumed) assert.ok(events.has(event), event);
  for (const event of stores.events_published) assert.ok(!events.has(event), event);
});

test("both guides place e-commerce in Madar core and point to the same scope and rollback plan", () => {
  const scope = read(stores.rollback_plan_ref);
  assert.ok(scope.includes("منصة مَدار الأعمال (HRB) للتجارة الإلكترونية وإدارة المتاجر"));
  for (const sector of ["البقالات", "الخضار والفواكه واللحوم", "المطاعم", "المغاسل", "قطع الغيار", "الأسر المنتجة", "المتاجر المحلية والدولية"]) {
    assert.ok(scope.includes(sector), sector);
  }
  assert.ok(scope.includes("## الرجوع"));
  for (const path of ["docs/PLATFORMS_GUIDE.md", "docs/architecture/PLATFORMS_GUIDE.md"]) {
    const guide = read(path);
    assert.ok(guide.includes(stores.rollback_plan_ref));
    assert.ok(guide.includes("متاجر مَدار وسوق الحي"));
    assert.doesNotMatch(guide, /^- التجارة الإلكترونية\.$/m);
  }
});
