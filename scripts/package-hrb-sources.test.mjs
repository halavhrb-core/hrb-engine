import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pack, verify } from "./package-hrb-sources.mjs";

test("package exactly the private HRB source set and reject broken artifacts", t => {
  const root = mkdtempSync(join(tmpdir(), "hrb-pack-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const policy = "config/source-governance.json";
  const paths = JSON.parse(readFileSync(policy)).canonical_sources.map(x => x.path);
  for (const p of [policy, ...paths]) cpSync(p, join(root, p));
  writeFileSync(join(root, ".env"), "NOT_A_SOURCE");
  const result = pack(root);
  const out = join(root, "dist/hrb-private");
  assert.equal(result.agents, 29);
  assert.equal(result.sources, 33);
  assert.deepEqual(verify(out), result);
  assert.deepEqual(pack(root), result);
  assert(!existsSync(join(root, "dist/public")));
  assert(!existsSync(join(out, ".env")));
  for (const path of paths) assert(readFileSync(path).equals(readFileSync(join(out, path))));
  const first = join(out, paths[0]);
  rmSync(first);
  writeFileSync(first, "changed");
  assert.throws(() => verify(out), /source receipt mismatch/);
  rmSync(first);
  assert.throws(() => verify(out), /ENOENT/);
  const original = join(root, paths[0]);
  rmSync(original);
  assert.throws(() => pack(root), /ENOENT/);
  if (process.platform !== "win32") {
    symlinkSync(join(root, ".env"), original);
    assert.throws(() => pack(root), /linked source/);
  }
});
