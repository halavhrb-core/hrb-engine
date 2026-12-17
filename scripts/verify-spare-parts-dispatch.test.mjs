import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dispatchPreview } from "../client/src/pages/inventory/dispatchPreview.ts";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const screen = read("client/src/pages/inventory/SparePartsDispatch.tsx");
const part = { id: 22, sku: "X22", name: "قطعة", quantity: 6, cost_price: "13.01", sell_price: "45.00" };

test("the list links to one mounted, inventory-guarded dispatch page", () => {
  const app = read("client/src/App.tsx");
  const path = 'path="inventory/spare-parts-dispatch"';
  assert.equal(app.split(path).length, 2);
  assert.match(app, /const SparePartsDispatch = lazy\(\(\) => import\("\.\/pages\/inventory\/SparePartsDispatch"\)\)/);
  const guard = app.indexOf('<Route element={<RouteGuard moduleCode="inventory" />}>');
  assert.notEqual(guard, -1);
  assert.ok(app.slice(guard, app.indexOf("</Route>", guard)).includes(path + " element={<SparePartsDispatch />}"));
  assert.match(read("client/src/pages/inventory/SpareParts.tsx"), /<Link to="\/inventory\/spare-parts-dispatch"/);
});

test("the screen uses tenant inventory, resets selection for search or paging, and never uses a selling price", () => {
  assert.match(screen, /trpc\.inventory\.listSpareParts\.useQuery/);
  assert.match(screen, /function selectPage[\s\S]*?partId: 0/);
  assert.match(screen, /setSearch\(e.target.value\); selectPage\(0\)/);
  assert.match(screen, /limit: PAGE_SIZE \+ 1, offset/);
  assert.doesNotMatch(screen, /trpc\.spareParts\.list|unitPrice|sell_price/);
});

test("the preview uses inventory cost and sums exact halalas, including zero cost", () => {
  assert.deepEqual(dispatchPreview(part, 3), { unitHalalas: 1301, totalHalalas: 3903 });
  assert.deepEqual(dispatchPreview({ ...part, quantity: "3", cost_price: 0 }, 3), { unitHalalas: 0, totalHalalas: 0 });
  assert.equal(dispatchPreview({ ...part, cost_price: "0.29" }, 2).totalHalalas, 58);
  assert.equal(dispatchPreview({ ...part, cost_price: "3.4000" }, 3).totalHalalas, 1020);
});

test("reject unavailable, stale, fractional, non-positive or excessive stock requests", () => {
  assert.equal(dispatchPreview(undefined, 1), null);
  for (const q of [0, -1, 0.9, 7, Infinity, NaN, "2"]) assert.equal(dispatchPreview(part, q), null);
  assert.equal(dispatchPreview({ ...part, quantity: 2_000_000 }, 1_000_001), null);
  assert.equal(dispatchPreview({ ...part, id: 0 }, 1), null);
  assert.equal(dispatchPreview({ ...part, quantity: 0 }, 1), null);
});

test("missing and unrepresentable costs cannot silently use the selling price", () => {
  for (const cost_price of [undefined, "", null, -4, NaN, Infinity, "0.001", "100000000000000000"]) {
    assert.equal(dispatchPreview({ ...part, cost_price }, 1), null);
  }
});

test("only explicit submit sends the existing key, and a failure does not rotate it", () => {
  assert.match(screen, /trpc\.logisticsAccounting\.processPartsTransaction\.useMutation/);
  assert.equal(screen.split("dispatch.mutate(").length, 2);
  assert.match(screen, /canSubmit = Boolean\(preview\) && parts.isSuccess && !parts.isFetching && !dispatch.isPending/);
  assert.match(screen, /canSubmit && dispatch.mutate\(\{[^}]*idempotencyKey,/);
  assert.match(screen, /<fieldset disabled=\{dispatch.isPending\}/);
  assert.doesNotMatch(screen.slice(screen.indexOf("onError:"), screen.indexOf("const rows =")), /setIdempotencyKey/);
  assert.match(screen, /result.deduplicated/);
  assert.match(screen, /مسودة قيد/);
  for (const key of ["listSpareParts","sparePartsSummary","listSparePartMovements"]) {
    assert.ok(screen.includes("utils.inventory." + key + ".invalidate()"));
  }
});
