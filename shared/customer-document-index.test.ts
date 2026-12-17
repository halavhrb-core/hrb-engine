import { test } from "vitest";
import assert from "node:assert/strict";
import { canReadDocumentIndex, documentViews, readDocumentRow } from "./customer-document-index";

const all = ["crm", "documents"];
for (const view of documentViews) {
  test(view + " checks both module availability and grants", () => {
    assert.equal(canReadDocumentIndex(view, all, all), true);
    assert.equal(canReadDocumentIndex(view, ["crm"], all), false);
    assert.equal(canReadDocumentIndex(view, all, ["crm"]), false);
    assert.equal(canReadDocumentIndex(view, ["documents"], all), view === "archive");
    assert.equal(canReadDocumentIndex(view, all, ["documents"]), view === "archive");
  });
}

const row = {
  id: "9007199254740993", title: "TEST", doc_type: "quotation",
  customer_name: "TEST-A", mime_type: null, size_bytes: "0",
  has_pointer: false, has_hash: false, created_at: "2026-12-16T22:00:00.000Z",
  storage_key: "TEST-ONLY", file_hash: "TEST-ONLY",
};

test("bigint ids and size survive without disclosing storage keys or raw hashes", () => {
  const item = readDocumentRow(row, "quotation");
  assert.equal(item.id, row.id);
  assert.equal(item.sizeBytes, "0");
  assert.equal(item.hasHash, false);
  assert.equal(item.hasPointer, false);
  assert.ok(!JSON.stringify(item).includes("TEST-ONLY"));
});

test("rejects missing links, customer names in archive projection and malformed data", () => {
  assert.throws(() => readDocumentRow(row, "archive"));
  assert.equal(readDocumentRow({ ...row, customer_name: null }, "archive").customerName, null);
  for (const invalid of [{ customer_name: null }, { has_hash: "false" }, { size_bytes: "-1" },
    { id: 1 }, { created_at: "invalid" }, { doc_type: "" }]) {
    assert.throws(() => readDocumentRow({ ...row, ...invalid }, "quotation"));
  }
});
