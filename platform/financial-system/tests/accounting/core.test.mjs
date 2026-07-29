import assert from "node:assert/strict";
import test from "node:test";
import { appendAudit, createDraft, parseMinorUnits, postEntry, reverseEntry, verifyAudit } from "../../packages/domain/dist/index.js";
const SAR = "SAR";
const input = {
  id: "entry-1", tenantId: "tenant-a", periodId: "period-1", occurredOn: "2026-07-29",
  description: "in-memory acceptance case",
  lines: [
    { accountId: "cash", debitMinor: 10050n, creditMinor: 0n, currency: SAR },
    { accountId: "equity", debitMinor: 0n, creditMinor: 10050n, currency: SAR }
  ]
};
test("balanced draft posts and remains immutable", () => {
  const posted = postEntry(createDraft(input), "open", "2026-07-29T00:00:00Z");
  assert.equal(posted.status, "posted");
  assert.equal(Object.isFrozen(posted), true);
  assert.equal(Object.isFrozen(posted.lines), true);
  assert.throws(() => { posted.lines[0].debitMinor = 0n; }, TypeError);
});
test("unbalanced and closed-period posting are rejected", () => {
  const unbalanced = createDraft({ ...input, lines: [input.lines[0], { ...input.lines[1], creditMinor: 10049n }] });
  assert.throws(() => postEntry(unbalanced, "open", "2026-07-29T00:00:00Z"), /balance/i);
  assert.throws(() => postEntry(createDraft(input), "closed", "2026-07-29T00:00:00Z"), /closed/i);
});
test("reversal swaps debit and credit and links the original", () => {
  const original = postEntry(createDraft(input), "open", "2026-07-29T00:00:00Z");
  const reversal = reverseEntry(original, "entry-2", "period-2", "2026-07-30");
  assert.equal(reversal.reversalOfId, original.id);
  assert.equal(reversal.lines[0].creditMinor, original.lines[0].debitMinor);
});
test("money uses exact minor units and rejects excessive scale", () => {
  assert.equal(parseMinorUnits("100.05"), 10005n);
  assert.throws(() => parseMinorUnits("1.001"), /scale/i);
});
test("audit chain detects modification", () => {
  const first = appendAudit([], {
    id: "audit-1", tenantId: "tenant-a", actorId: "actor-1", action: "journal.create",
    resourceType: "journal", resourceId: "entry-1", occurredAt: "2026-07-29T00:00:00Z", details: { status: "draft" }
  });
  const chain = appendAudit(first, {
    id: "audit-2", tenantId: "tenant-a", actorId: "actor-2", action: "journal.approve",
    resourceType: "journal", resourceId: "entry-1", occurredAt: "2026-07-29T00:01:00Z", details: { status: "approved" }
  });
  assert.equal(verifyAudit(chain), true);
  assert.equal(verifyAudit([{ ...chain[0], action: "changed" }, chain[1]]), false);
});
