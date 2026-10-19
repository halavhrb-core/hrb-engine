import assert from "node:assert/strict";
import test from "node:test";
import { createScanDraft, discardScanDraft, loadScanDraft, saveScanDraft, saveScanDraftWithReadback, scanDraftKey, updateScanDraft } from "../client/src/onboarding/scanDraft.ts";

class MemoryStore {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const source = {
  tenantId: "tenant-a", ownerKey: "Owner@Example.invalid", identifierType: "QR",
  identifier: "https://id.gs1.org/01/09506000134352/10/LOT-2026", itemName: "عبوة اختبار", labelColor: "DARK_PINK", revision: 1,
};

test("persists and resumes a GS1 Digital Link candidate only in its tenant/user scope", () => {
  const store = new MemoryStore();
  const draft = createScanDraft(source, new Date("2026-10-19T07:00:00Z"), "draft-1");
  saveScanDraft(store, draft);
  assert.deepEqual(loadScanDraft(store, "tenant-a", "owner@example.invalid"), draft);
  assert.equal(loadScanDraft(store, "tenant-b", "owner@example.invalid"), null);
  assert.equal(loadScanDraft(store, "tenant-a", "other@example.invalid"), null);
});

test("keeps the three approved label colors and rejects unsupported values", () => {
  for (const labelColor of ["DARK_PINK", "BLUE", "YELLOW"]) assert.equal(createScanDraft({ ...source, labelColor }, undefined, `draft-${labelColor}`).labelColor, labelColor);
  assert.throws(() => createScanDraft({ ...source, labelColor: "GREEN" }, undefined, "draft-green"), /INVALID_SCAN_DRAFT/);
});

test("accepts a long QR URI without pretending to parse its AIs and caps linear barcodes", () => {
  assert.equal(createScanDraft({ ...source, identifier: `https://id.gs1.org/01/09506000134352?x=${"a".repeat(300)}` }, undefined, "draft-long").identifierType, "QR");
  assert.throws(() => createScanDraft({ ...source, identifierType: "BARCODE", identifier: "1".repeat(257) }, undefined, "draft-barcode"), /INVALID_SCAN_DRAFT/);
});

test("drops corrupt local data and supports an explicit discard", () => {
  const store = new MemoryStore();
  const key = scanDraftKey("tenant-a", "owner@example.invalid");
  store.setItem(key, "{not-json");
  assert.equal(loadScanDraft(store, "tenant-a", "owner@example.invalid"), null);
  const draft = createScanDraft(source, undefined, "draft-2"); saveScanDraft(store, draft); discardScanDraft(store, draft.tenantId, draft.ownerKey);
  assert.equal(loadScanDraft(store, draft.tenantId, draft.ownerKey), null);
});

test("updates one resumable draft revision and verifies the storage readback", () => {
  const store = new MemoryStore();
  const first = createScanDraft(source, new Date("2026-10-19T07:00:00Z"), "draft-revision");
  const saved = saveScanDraftWithReadback(store, first);
  const updated = updateScanDraft(saved, { ...source, itemName: "عبوة محدثة" }, new Date("2026-10-19T07:05:00Z"));
  assert.equal(updated.draftId, first.draftId);
  assert.equal(updated.revision, 2);
  assert.equal(saveScanDraftWithReadback(store, updated).itemName, "عبوة محدثة");
});

test("preserves confirmation only for unchanged content and clears it after an edit", () => {
  const confirmed = {
    ...createScanDraft(source, undefined, "draft-confirmed"),
    confirmation: { requestId: "request-1", status: "PREFILLED", confirmedAt: "2026-10-19T07:00:00Z" },
  };
  assert.equal(updateScanDraft(confirmed, source).confirmation?.requestId, "request-1");
  assert.equal(updateScanDraft(confirmed, { ...source, labelColor: "BLUE" }).confirmation, undefined);
});

test("fails closed when local storage does not persist the exact draft", () => {
  const broken = { getItem() { return null; }, setItem() {}, removeItem() {} };
  assert.throws(() => saveScanDraftWithReadback(broken, createScanDraft(source)), /LOCAL_DRAFT_READBACK_MISMATCH/);
});

