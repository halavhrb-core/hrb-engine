import { test } from "vitest";
import assert from "node:assert/strict";
import { canViewProjectFiles, projectFileMetadata } from "./project-files";
import { checkedCount, overviewRows } from "./tenant-overview";

test("enabled projects with two grants require documents to be enabled as well", () => {
  const modules = ["construction", "documents"];
  const grants = ["projects", "documents"];
  assert.ok(canViewProjectFiles(modules, grants));
  assert.ok(canViewProjectFiles(modules, ["*"]));
  for (const single of modules) assert.ok(!canViewProjectFiles([single], grants));
  for (const single of grants) assert.ok(!canViewProjectFiles(modules, [single]));
});

test("preserves large document ids and rejects absent or malformed project links", () => {
  const row = {
    id: "9007199254740993", project_id: 5, project_name: "TEST-A", doc_type: "boq",
    created_at: "2026-12-17T01:00:00Z", title: null, has_pointer: true, has_hash: false,
    storage_key: "TEST-ONLY", file_hash: "TEST-ONLY",
  };
  const meta = projectFileMetadata(row);
  assert.equal(meta.id, row.id);
  assert.ok(!JSON.stringify(meta).includes("TEST-ONLY"));
  for (const bad of [{project_id: null}, {project_name: ""}, {created_at: "invalid"}, {has_hash: "true"}]) {
    assert.throws(() => projectFileMetadata({ ...row, ...bad }));
  }
});

test("missing aggregates are not a count of zero", () => {
  assert.equal(checkedCount("0"), 0);
  assert.equal(checkedCount(17), 17);
  for (const raw of [null, undefined, -1, "", "1.5", "  ", 1.1, NaN, "9007199254740992"]) {
    assert.throws(() => checkedCount(raw));
  }
});

test("a restricted metric is omitted while a measured zero is retained", () => {
  const hidden = { customers: null, invoices: null, locations: null, vehicles: null, drivers: null, shipments: null, trips: null };
  assert.deepEqual(overviewRows(hidden), []);
  assert.deepEqual(overviewRows({ ...hidden, shipments: 0 }), [{ label: "الشحنات", count: 0 }]);
  assert.equal(overviewRows({ ...hidden, invoices: NaN }), undefined);
});
