import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { customerChatHome, isCustomerLoginDefault } from "../../client/src/lib/eliasEntry.ts";

const workspace = {
  access: { shell: "TENANT_USER", isPlatformOwner: false, permissions: ["dashboard"] },
  tenant: { id: "demo", status: "active" },
  enabledModules: ["dashboard"],
};
const source = path => readFileSync(new URL("../../client/src/" + path, import.meta.url), "utf8");

test("only authenticated active Madar tenant workspaces can default to Elias", () => {
  for (const shell of ["TENANT_ADMIN", "TENANT_USER"]) {
    assert.equal(customerChatHome("business", { ...workspace, access: { ...workspace.access, shell } }), true);
  }
  for (const scope of ["office", "ledger", "", undefined]) assert.equal(customerChatHome(scope, workspace), false);
  for (const change of [
    { enabledModules: [] },
    { tenant: { id: "platform", status: "active" } },
    { tenant: { id: "demo", status: "suspended" } },
    { access: { ...workspace.access, permissions: [] } },
    { access: { ...workspace.access, isPlatformOwner: true } },
    { access: { ...workspace.access, shell: "PLATFORM_OWNER" } },
    { access: { ...workspace.access, shell: "UNKNOWN" } },
  ]) assert.equal(customerChatHome("business", { ...workspace, ...change }), false);
  assert.equal(customerChatHome("business"), false);
});

test("generic customer login only, retaining named links, owner access and onboarding", () => {
  for (const path of ["/dashboard", "/admin"]) {
    assert.equal(isCustomerLoginDefault("business", path, null), true);
    assert.equal(isCustomerLoginDefault("office", path, null), false);
    for (const next of ["/dashboard", "/accounting", "/advisor", "/activation", "/privacy"]) {
      assert.equal(isCustomerLoginDefault("business", path, next), false);
    }
  }
  for (const path of ["/subscriber", "/activation", "/onboarding", "/admin/platform", "/m/client", "/privacy", "/dashboard?foo=1", "//example.org"]) {
    assert.equal(isCustomerLoginDefault("business", path, null), false);
  }
});

test("home preserves route guards, owner separation, callbacks and the explicit dashboard route", () => {
  const shell = source("components/Layout.tsx");
  assert.match(shell, /chatHome && location\.pathname === "\/" && !location\.search && !location\.hash/);
  assert.match(shell, /<Navigate to="\/advisor" replace/);
  const app = source("App.tsx");
  const underGuard = guard => app.split(guard).slice(1).map(group => group.split("</Route>")[0]).join("\n");
  assert.match(underGuard('<Route element={<RouteGuard moduleCode="dashboard" />}>'), /path="advisor" element=\{<TenantAdvisorPage/);
  assert.match(underGuard('<Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>'), /path="admin\/agent-console"/);
  assert.match(app, /path="dashboard" element=\{<Dashboard/);
  assert.match(app, /path="activation" element=\{<ActivationJourneyPage/);
});

test("tenant chat exposes no owner transport and inserts reviewed text into a draft only", () => {
  const page = source("pages/TenantAdvisorPage.tsx");
  assert.match(page, /المتحدث الرسمي لمَدار الأعمال/);
  assert.match(page, /trpc\.tenantAdvisor\.ask\.useMutation/);
  assert.doesNotMatch(page, /\/api\/owner|admin\/agent-console|OwnerN8nChat|ownerExecution/);
  assert.match(page, /EliasMediaPicker remaining=\{remaining\} disabled=\{busy\} admitted=\{admitted\}/);
  assert.match(page, /storageReady=\{status.data\?\.privateMediaReady === true\} onInsert=\{insertReviewedText\}/);
  const picker = source("components/EliasMediaPicker.tsx");
  assert.match(picker, /canUpload = admitted && storageReady && !disabled/);
  assert.match(picker, /localOnly=\{!admitted\}/);
  assert.match(picker, /if \(admitted && !disabled && text.length <= remaining\)/);
  assert.match(picker, /canUpload && !reviewInfo/);
  assert.match(picker, /canUpload && <AdvisorMediaUpload/);
  const insert = page.slice(page.indexOf("function insertReviewedText"), page.indexOf("useEffect(()"));
  assert.match(insert, /setDraft\(/);
  assert.doesNotMatch(insert, /mutateAsync|fetch\(|submit\(/);
  assert.match(page, /navigate\("\/dashboard"\)/);
  assert.match(page, /navigate\("\/onboarding"\)/);
});
