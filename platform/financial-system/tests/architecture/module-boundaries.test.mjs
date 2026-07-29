import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const modulesDir = new URL("modules/", root);

test("all approved modules declare an architectural boundary", async () => {
  const expected = [
    "accounting", "approvals", "assets", "audit", "documents", "extraction",
    "guarantees", "identity", "integrations", "inventory", "organizations", "periods",
    "purchases", "reporting", "sales", "tax", "treasury"
  ];
  const actual = (await readdir(modulesDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(actual, expected.sort());
});

test("only accounting may declare direct financial impact", async () => {
  const entries = await readdir(modulesDir, { withFileTypes: true });
  for (const entry of entries.filter((item) => item.isDirectory())) {
    const path = join(modulesDir.pathname, entry.name, "module.json");
    const manifest = JSON.parse(await readFile(path, "utf8"));
    assert.equal(
      manifest.mayPostFinancialImpact,
      entry.name === "accounting",
      `${entry.name} has an invalid financial-impact boundary`
    );
  }
});

test("deferred integrations and extraction remain disabled", async () => {
  for (const name of ["integrations", "extraction", "tax"]) {
    const manifest = JSON.parse(
      await readFile(new URL(`modules/${name}/module.json`, root), "utf8")
    );
    assert.equal(manifest.status, "disabled");
  }
});
