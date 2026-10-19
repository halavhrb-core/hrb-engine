import assert from "node:assert/strict";
import test from "node:test";
import {
  PrefillInventoryTransitionError,
  decidePrefillInventoryCreation,
  inventoryItemIdFromResultReference,
  inventoryItemResultReference,
  isStoredPrefillItemDraft,
} from "../server/onboarding/prefillInventory.ts";

const draft = { displayName: "صنف معتمد", labelColor: "DARK_PINK" };

test("accepts only a bounded item draft and the three approved label colors", () => {
  for (const labelColor of ["DARK_PINK", "BLUE", "YELLOW"]) {
    assert.equal(isStoredPrefillItemDraft({ ...draft, labelColor }), true);
  }
  assert.equal(isStoredPrefillItemDraft({ ...draft, labelColor: "GREEN" }), false);
  assert.equal(isStoredPrefillItemDraft({ displayName: "x", labelColor: "BLUE" }), false);
});

test("creates only from a confirmed request with item evidence", () => {
  assert.deepEqual(decidePrefillInventoryCreation({
    status: "CONFIRMED", hasItemDraft: true, resultReference: null, requestedSku: "SKU-1",
  }), { action: "CREATE", itemId: null });
  assert.throws(
    () => decidePrefillInventoryCreation({ status: "PREFILLED", hasItemDraft: true, resultReference: null, requestedSku: "SKU-1" }),
    error => error instanceof PrefillInventoryTransitionError && error.code === "PREFILL_NOT_APPROVED",
  );
  assert.throws(
    () => decidePrefillInventoryCreation({ status: "CONFIRMED", hasItemDraft: false, resultReference: null, requestedSku: "SKU-1" }),
    error => error instanceof PrefillInventoryTransitionError && error.code === "ITEM_DRAFT_REQUIRED",
  );
});

test("encodes one bounded result reference and rejects malformed references", () => {
  assert.equal(inventoryItemResultReference(42), "inventory-item:42");
  assert.equal(inventoryItemIdFromResultReference("inventory-item:42"), 42);
  assert.throws(
    () => inventoryItemIdFromResultReference("inventory-item:0"),
    error => error instanceof PrefillInventoryTransitionError && error.code === "PREFILL_ITEM_RESULT_REFERENCE_INVALID",
  );
});

test("reuses the same item for the same SKU and rejects a changed SKU", () => {
  assert.deepEqual(decidePrefillInventoryCreation({
    status: "CONFIRMED", hasItemDraft: true, resultReference: "inventory-item:42",
    requestedSku: "SKU-1", existingItem: { id: 42, sku: "SKU-1" },
  }), { action: "REUSE", itemId: 42 });
  assert.throws(
    () => decidePrefillInventoryCreation({
      status: "CONFIRMED", hasItemDraft: true, resultReference: "inventory-item:42",
      requestedSku: "SKU-2", existingItem: { id: 42, sku: "SKU-1" },
    }),
    error => error instanceof PrefillInventoryTransitionError && error.code === "PREFILL_ITEM_CREATION_CONFLICT",
  );
});

test("fails closed when a recorded result no longer belongs to the tenant readback", () => {
  assert.throws(
    () => decidePrefillInventoryCreation({
      status: "CONFIRMED", hasItemDraft: true, resultReference: "inventory-item:42",
      requestedSku: "SKU-1", existingItem: null,
    }),
    error => error instanceof PrefillInventoryTransitionError && error.code === "PREFILL_ITEM_RESULT_MISSING",
  );
});
