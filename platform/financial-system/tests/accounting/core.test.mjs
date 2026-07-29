import assert from "node:assert/strict";
import test from "node:test";
import {
  appendAudit,
  approveEntry,
  assertAccountDefinition,
  createDraft,
  parseMinorUnits,
  postEntry,
  reverseEntry,
  submitEntry,
  verifyAudit
} from "../../packages/domain/dist/index.js";
const SAR = "SAR";
const input = {
  id: "entry-1", tenantId: "tenant-a", legalEntityId: "entity-a", branchId: "branch-a",
  periodId: "period-1", initiatorId: "actor-1", occurredOn: "2026-07-29",
  recordedAt: "2026-07-29T00:00:00Z", description: "in-memory acceptance case",
  source: { kind: "document", evidenceId: "evidence-1" },
  lines: [
    {
      accountId: "cash", legalEntityId: "entity-a", branchId: "branch-a",
      debitMinor: 10050n, creditMinor: 0n, currency: SAR
    },
    {
      accountId: "equity", legalEntityId: "entity-a", branchId: "branch-a",
      debitMinor: 0n, creditMinor: 10050n, currency: SAR
    }
  ]
};
function approvedEntry(value = input) {
  const submitted = submitEntry(createDraft(value), "2026-07-29T00:01:00Z");
  return approveEntry(submitted, "actor-2", "2026-07-29T00:02:00Z");
}
test("balanced approved entry posts and remains immutable", () => {
  const posted = postEntry(approvedEntry(), "open", "2026-07-29T00:03:00Z");
  assert.equal(posted.status, "posted");
  assert.equal(Object.isFrozen(posted), true);
  assert.equal(Object.isFrozen(posted.lines), true);
  assert.equal(Object.isFrozen(posted.source), true);
  assert.throws(() => { posted.lines[0].debitMinor = 0n; }, TypeError);
});
test("unbalanced and closed-period posting are rejected", () => {
  const unbalanced = createDraft({ ...input, lines: [input.lines[0], { ...input.lines[1], creditMinor: 10049n }] });
  assert.throws(() => submitEntry(unbalanced, "2026-07-29T00:01:00Z"), /balance/i);
  assert.throws(() => postEntry(approvedEntry(), "closed", "2026-07-29T00:03:00Z"), /closed/i);
});
test("reversal swaps debit and credit and links the original", () => {
  const original = postEntry(approvedEntry(), "open", "2026-07-29T00:03:00Z");
  const reversal = reverseEntry(original, {
    id: "entry-2", periodId: "period-2", initiatorId: "actor-3",
    occurredOn: "2026-07-30", recordedAt: "2026-07-30T00:00:00Z",
    reason: "Documented correction"
  });
  assert.equal(reversal.reversalOfId, original.id);
  assert.equal(reversal.lines[0].creditMinor, original.lines[0].debitMinor);
  assert.equal(reversal.legalEntityId, original.legalEntityId);
  assert.equal(reversal.branchId, original.branchId);
});
test("entry lifecycle requires submission, approval, and separation of duties", () => {
  const draft = createDraft(input);
  assert.throws(() => postEntry(draft, "open", "2026-07-29T00:03:00Z"), /approved/i);
  const submitted = submitEntry(draft, "2026-07-29T00:01:00Z");
  assert.throws(() => approveEntry(submitted, "actor-1", "2026-07-29T00:02:00Z"), /initiator/i);
  assert.equal(approveEntry(submitted, "actor-2", "2026-07-29T00:02:00Z").status, "approved");
});
test("cross-company and cross-branch lines are rejected", () => {
  assert.throws(() => createDraft({
    ...input,
    lines: [{ ...input.lines[0], legalEntityId: "entity-b" }, input.lines[1]]
  }), /legal entity/i);
  assert.throws(() => createDraft({
    ...input,
    lines: [{ ...input.lines[0], branchId: "branch-b" }, input.lines[1]]
  }), /branch/i);
});
test("manual and adjustment entries require a documented reason", () => {
  assert.throws(() => createDraft({
    ...input,
    source: { kind: "manual", reason: " " }
  }), /reason/i);
});
test("chart account nature must match its normal balance", () => {
  assert.doesNotThrow(() => assertAccountDefinition({
    id: "cash", tenantId: "tenant-a", legalEntityId: "entity-a",
    code: "1100", name: "Cash", kind: "asset", normalBalance: "debit",
    isContra: false, postingAllowed: true
  }));
  assert.doesNotThrow(() => assertAccountDefinition({
    id: "accumulated-depreciation", tenantId: "tenant-a", legalEntityId: "entity-a",
    code: "1190", name: "Accumulated depreciation", kind: "asset",
    isContra: true, normalBalance: "credit", postingAllowed: true
  }));
  assert.throws(() => assertAccountDefinition({
    id: "revenue", tenantId: "tenant-a", legalEntityId: "entity-a",
    code: "4100", name: "Revenue", kind: "revenue", normalBalance: "debit",
    isContra: false, postingAllowed: true
  }), /normal balance/i);
});
test("money uses exact minor units and rejects excessive scale", () => {
  assert.equal(parseMinorUnits("100.05"), 10005n);
  assert.throws(() => parseMinorUnits("1.001"), /scale/i);
});
test("audit chain detects modification", () => {
  const first = appendAudit([], {
    id: "audit-1", tenantId: "tenant-a", legalEntityId: "entity-a",
    branchId: "branch-a", actorId: "actor-1", action: "journal.create",
    resourceType: "journal", resourceId: "entry-1", occurredAt: "2026-07-29T00:00:00Z", details: { status: "draft" }
  });
  const chain = appendAudit(first, {
    id: "audit-2", tenantId: "tenant-a", legalEntityId: "entity-a",
    branchId: "branch-a", actorId: "actor-2", action: "journal.approve",
    resourceType: "journal", resourceId: "entry-1", occurredAt: "2026-07-29T00:01:00Z", details: { status: "approved" }
  });
  assert.equal(verifyAudit(chain), true);
  assert.equal(verifyAudit([{ ...chain[0], action: "changed" }, chain[1]]), false);
});
test("audit chain cannot cross legal entities", () => {
  const first = appendAudit([], {
    id: "audit-1", tenantId: "tenant-a", legalEntityId: "entity-a",
    actorId: "actor-1", action: "journal.create",
    resourceType: "journal", resourceId: "entry-1",
    occurredAt: "2026-07-29T00:00:00Z", details: {}
  });
  assert.throws(() => appendAudit(first, {
    id: "audit-2", tenantId: "tenant-a", legalEntityId: "entity-b",
    actorId: "actor-2", action: "journal.read",
    resourceType: "journal", resourceId: "entry-1",
    occurredAt: "2026-07-29T00:01:00Z", details: {}
  }), /legal-entity/i);
});
