import assert from "node:assert/strict";
import test from "node:test";
import { authorize, defaultDecision } from "../../packages/permissions/dist/index.js";
const scope = {
  actorLegalEntityIds: ["entity-a"],
  resourceLegalEntityId: "entity-a",
  actorBranchIds: ["branch-a"]
};
test("default authorization decision is deny", () => {
  assert.equal(defaultDecision, "deny");
});
test("tenant mismatch is denied even with a matching role", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-b", actorId: "actor-1",
    ...scope, roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "tenant_mismatch" });
});
test("legal entity mismatch is denied before role evaluation", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
    ...scope, resourceLegalEntityId: "entity-b",
    roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "legal_entity_mismatch" });
});
test("branch mismatch is denied before role evaluation", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
    ...scope, resourceBranchId: "branch-b",
    roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "branch_mismatch" });
});
test("initiator cannot approve the same sensitive operation", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
    ...scope, resourceBranchId: "branch-a",
    initiatorId: "actor-1", roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "self_approval_prohibited" });
});
test("advisory proposal owner cannot approve the same proposal", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
    ...scope, resourceBranchId: "branch-a",
    initiatorId: "actor-1", roles: ["approver"], action: "advisory.approve"
  }), { decision: "deny", reason: "self_approval_prohibited" });
});
test("guarantee author cannot verify an instrument or approve its rule set", () => {
  for (const action of ["guarantee.verify", "guarantee.approve_rule_set"]) {
    assert.deepEqual(authorize({
      actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
      ...scope, resourceBranchId: "branch-a",
      initiatorId: "actor-1", roles: ["approver"], action
    }), { decision: "deny", reason: "self_approval_prohibited" });
  }
});
test("delivery package permissions preserve separation of duties", () => {
  const base = {
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-2",
    ...scope, resourceBranchId: "branch-a", initiatorId: "actor-1"
  };
  assert.equal(authorize({ ...base, roles: ["accountant"], action: "lease.measure" }).decision, "allow");
  assert.equal(authorize({ ...base, roles: ["accountant"], action: "advisory.approve" }).decision, "deny");
  assert.equal(authorize({ ...base, roles: ["approver"], action: "advisory.approve" }).decision, "allow");
  assert.equal(authorize({ ...base, roles: ["finance_manager"], action: "advisory.apply" }).decision, "allow");
  assert.equal(authorize({ ...base, roles: ["auditor"], action: "zatca.prepare" }).decision, "deny");
  assert.equal(authorize({ ...base, roles: ["accountant"], action: "guarantee.evaluate" }).decision, "allow");
  assert.equal(authorize({ ...base, roles: ["accountant"], action: "guarantee.verify" }).decision, "deny");
  assert.equal(authorize({ ...base, roles: ["approver"], action: "guarantee.verify" }).decision, "allow");
});
test("explicit role permission grants the action", () => {
  assert.equal(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-2",
    ...scope, resourceBranchId: "branch-a",
    initiatorId: "actor-1", roles: ["approver"], action: "journal.approve"
  }).decision, "allow");
});
test("all-branch scope is explicit and still constrained to the legal entity", () => {
  assert.equal(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-2",
    ...scope, actorBranchIds: "all", resourceBranchId: "branch-b",
    roles: ["auditor"], action: "report.read"
  }).decision, "allow");
});
