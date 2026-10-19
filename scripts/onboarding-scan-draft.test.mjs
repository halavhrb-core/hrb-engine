import assert from "node:assert/strict";
import test from "node:test";
import { createScanDraft, discardScanDraft, loadScanDraft, reconcileScanDraftReceipt, saveScanDraft, saveScanDraftWithReadback, scanDraftKey, updateScanDraft } from "../client/src/onboarding/scanDraft.ts";
import { normalizeScanCandidate, ScanConsensus, scanImageRejection, scanTypeFromFormat } from "../client/src/onboarding/scanPolicy.ts";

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

test("maps only explicitly supported detector formats", () => {
  assert.equal(scanTypeFromFormat("qr_code"), "QR");
  for (const format of ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e"]) assert.equal(scanTypeFromFormat(format), "BARCODE");
  assert.equal(scanTypeFromFormat("aztec"), null);
  assert.equal(scanTypeFromFormat(undefined), null);
});

test("normalizes a candidate without interpreting GS1 fields", () => {
  assert.deepEqual(normalizeScanCandidate("  https://id.gs1.org/01/09506000134352/10/LOT-2026  ", "QR"), {
    value: "https://id.gs1.org/01/09506000134352/10/LOT-2026", type: "QR",
  });
  assert.throws(() => normalizeScanCandidate(" ", "QR"), /INVALID_SCAN_CANDIDATE/);
  assert.throws(() => normalizeScanCandidate("1".repeat(257), "BARCODE"), /INVALID_SCAN_CANDIDATE/);
});

test("accepts only bounded local image inputs", () => {
  assert.equal(scanImageRejection({ type: "image/jpeg", size: 1024 }), null);
  assert.equal(scanImageRejection({ type: "image/png", size: 1024 }), null);
  assert.equal(scanImageRejection({ type: "image/webp", size: 1024 }), null);
  assert.equal(scanImageRejection({ type: "image/svg+xml", size: 1024 }), "UNSUPPORTED_IMAGE_TYPE");
  assert.equal(scanImageRejection({ type: "image/jpeg", size: 0 }), "IMAGE_TOO_LARGE");
  assert.equal(scanImageRejection({ type: "image/jpeg", size: 12 * 1024 * 1024 + 1 }), "IMAGE_TOO_LARGE");
});

test("requires two identical camera candidates before acceptance", () => {
  const policy = new ScanConsensus(2);
  const first = { value: "09506000134352", type: "BARCODE" };
  assert.equal(policy.accept(first), null);
  assert.deepEqual(policy.accept(first), first);
});

test("resets camera consensus on a different value or type", () => {
  const policy = new ScanConsensus(2);
  const qr = { value: "same-value", type: "QR" };
  const barcode = { value: "same-value", type: "BARCODE" };
  assert.equal(policy.accept(qr), null);
  assert.equal(policy.accept(barcode), null);
  assert.deepEqual(policy.accept(barcode), barcode);
  policy.reset();
  assert.equal(policy.accept(barcode), null);
});

test("rejects an invalid consensus threshold", () => {
  assert.throws(() => new ScanConsensus(0), /INVALID_SCAN_CONSENSUS/);
});

test("matches a local receipt to the tenant-safe server record and advances status", () => {
  const confirmed = {
    ...createScanDraft(source, new Date("2026-10-19T17:00:00Z"), "draft-readback"),
    confirmation: { requestId: "request-1", status: "PREFILL_PENDING_CONFIRMATION", confirmedAt: "2026-10-19T17:00:00Z" },
  };
  const result = reconcileScanDraftReceipt(confirmed, [{
    requestId: "request-1", identifierType: "QR", status: "CONFIRMED", resultReference: "inventory-item:item-1",
    itemDraft: { displayName: source.itemName, labelColor: "DARK_PINK" },
  }], new Date("2026-10-19T17:05:00Z"));
  assert.equal(result.state, "MATCHED");
  assert.equal(result.draft.revision, 2);
  assert.equal(result.draft.confirmation?.status, "CONFIRMED");
  assert.equal(result.draft.confirmation?.resultReference, "inventory-item:item-1");
  assert.equal(result.draft.confirmation?.verifiedAt, "2026-10-19T17:05:00.000Z");
});

test("does not churn a previously matched receipt", () => {
  const confirmed = {
    ...createScanDraft(source, new Date("2026-10-19T17:00:00Z"), "draft-stable"),
    confirmation: { requestId: "request-2", status: "CONFIRMED", confirmedAt: "2026-10-19T17:00:00Z", verifiedAt: "2026-10-19T17:01:00Z" },
  };
  const result = reconcileScanDraftReceipt(confirmed, [{
    requestId: "request-2", identifierType: "QR", status: "CONFIRMED", itemDraft: { displayName: source.itemName, labelColor: "DARK_PINK" },
  }], new Date("2026-10-19T17:10:00Z"));
  assert.equal(result.state, "MATCHED");
  assert.equal(result.draft, confirmed);
});

test("keeps a missing receipt unverified because the server list is bounded", () => {
  const confirmed = {
    ...createScanDraft(source, undefined, "draft-missing"),
    confirmation: { requestId: "request-old", status: "PREFILLED", confirmedAt: "2026-10-19T17:00:00Z" },
  };
  const result = reconcileScanDraftReceipt(confirmed, []);
  assert.equal(result.state, "MISSING");
  assert.equal(result.draft, confirmed);
});

test("clears a conflicting local receipt instead of trusting stale content", () => {
  const confirmed = {
    ...createScanDraft(source, undefined, "draft-conflict"),
    confirmation: { requestId: "request-3", status: "PREFILLED", confirmedAt: "2026-10-19T17:00:00Z" },
  };
  const result = reconcileScanDraftReceipt(confirmed, [{
    requestId: "request-3", identifierType: "QR", status: "CONFIRMED", itemDraft: { displayName: "عنصر مختلف", labelColor: "BLUE" },
  }], new Date("2026-10-19T17:15:00Z"));
  assert.equal(result.state, "CONFLICT");
  assert.equal(result.draft.confirmation, undefined);
  assert.equal(result.draft.revision, 2);
});

test("rejects a malformed persisted server receipt", () => {
  const store = new MemoryStore();
  const draft = createScanDraft(source, undefined, "draft-malformed-receipt");
  store.setItem(scanDraftKey(draft.tenantId, draft.ownerKey), JSON.stringify({ ...draft, confirmation: { requestId: "", status: "", confirmedAt: "" } }));
  assert.equal(loadScanDraft(store, draft.tenantId, draft.ownerKey), null);
});

