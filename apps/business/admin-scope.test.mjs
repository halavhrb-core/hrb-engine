import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { businessSelection, isBusinessModule, roleScopeRules } from "../../client/src/pages/admin/businessScope.ts";

const source = file => readFileSync(new URL("../../client/src/pages/" + file, import.meta.url), "utf8");

test("Business offers commercial capabilities only, including GPS, accounting and AI", () => {
  const accepted = ["logistics", "accounting", "ai_services", "inventory", "retail", "monitoring"];
  assert.deepEqual([...accepted, "agriculture", "office_services", "unknown"].filter(isBusinessModule), accepted);
  assert.match(source("admin/ModuleManagement.tsx"), /filter\(module => isBusinessModule\(module.id\)\)/);
  assert.match(source("admin/Roles.tsx"), /tracking/);
});

test("editing a tenant preserves hidden assignments and cannot add new hidden ones", () => {
  const before = Object.freeze(["agriculture", "retail"]);
  assert.deepEqual(businessSelection(["retail", "logistics"], ["office_services", "logistics"], before),
    ["agriculture", "logistics"]);
});

test("copying never transfers hidden permissions or grants an implicit default", () => {
  const visible = ["fleet", "tracking", "accounting", "ai_services"];
  assert.deepEqual(businessSelection(visible, ["agriculture", "office_services"]), []);
  assert.deepEqual(businessSelection(visible, ["agriculture", "fleet", "tracking"]), ["fleet", "tracking"]);
  assert.deepEqual(businessSelection(visible, ["accounting"], ["tracking", "agriculture"]), ["agriculture", "accounting"]);
});

test("scope restrictions are preserved on editing and invalid restrictions fail closed", () => {
  const rules = { branches: ["a", "b"] };
  assert.deepEqual(roleScopeRules(rules), rules);
  for (const bad of [null, [], { branches: "a" }, { branches: [12] }]) assert.throws(() => roleScopeRules(bad));
  assert.match(source("admin/Roles.tsx"), /scopeRules: roleScopeRules\(original.scope_rules\)/);
});

test("both Business CRM entries reach commercial customers without an Office panel", () => {
  const crm = source("crm/CRMDashboard.tsx");
  assert.match(crm, /logistics\/Customers/);
  assert.doesNotMatch(crm, /office_services|GovernmentServicesPanel|OfficeReadinessPanel|ResidentInvestmentReadiness/);
});

test("the command form validates prefilled capture requests against the same choices it displays", () => {
  const card = source("../components/TenantCommandCard.tsx");
  assert.match(card, /command\?\.id === "capture.start"/);
  assert.match(card, /\["factory", "warehouse", "store", "office", "site"\]\.includes\(option.value\)/);
  assert.match(card, /definition.fields.map/);
  assert.match(card, /validateCommandValues\(definition, values\)/);
});
