import assert from "node:assert/strict";
import test from "node:test";
import { authorize, defaultDecision } from "../../packages/permissions/dist/index.js";
test("default authorization decision is deny", () => {
  assert.equal(defaultDecision, "deny");
});
test("tenant mismatch is denied even with a matching role", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-b", actorId: "actor-1",
    roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "tenant_mismatch" });
});
test("initiator cannot approve the same sensitive operation", () => {
  assert.deepEqual(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-1",
    initiatorId: "actor-1", roles: ["approver"], action: "journal.approve"
  }), { decision: "deny", reason: "self_approval_prohibited" });
});
test("explicit role permission grants the action", () => {
  assert.equal(authorize({
    actorTenantId: "tenant-a", resourceTenantId: "tenant-a", actorId: "actor-2",
    initiatorId: "actor-1", roles: ["approver"], action: "journal.approve"
  }).decision, "allow");
});
