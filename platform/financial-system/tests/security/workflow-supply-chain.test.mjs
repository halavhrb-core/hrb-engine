import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const workflows = new URL("../../../../.github/workflows/", import.meta.url);

async function workflowSources() {
  const names = (await readdir(workflows))
    .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
    .sort();
  return Promise.all(names.map(async (name) => ({
    name,
    source: await readFile(new URL(name, workflows), "utf8")
  })));
}

test("third-party workflow actions are pinned to full commit SHAs", async () => {
  const sources = await workflowSources();
  assert.ok(sources.length > 0, "At least one workflow is required");
  for (const { name, source } of sources) {
    for (const line of source.split("\n")) {
      const match = line.match(/^\s*uses:\s*([^\s#]+)/);
      if (!match || match[1].startsWith("./")) continue;
      assert.match(
        match[1],
        /^[^@\s]+@[0-9a-f]{40}$/i,
        `${name}: external action must use a full commit SHA`
      );
    }
  }
});

test("workflows use explicit least privilege and avoid unsafe PR checkout", async () => {
  for (const { name, source } of await workflowSources()) {
    assert.match(source, /^permissions:\s*\n(?:^[ \t]+.+\n?)+/m, `${name}: permissions missing`);
    assert.doesNotMatch(source, /^\s*permissions:\s*write-all\s*$/m, name);
    assert.doesNotMatch(source, /^\s*contents:\s*write\s*$/m, name);
    if (/^\s*pull_request_target:\s*$/m.test(source)) {
      assert.doesNotMatch(source, /uses:\s*actions\/checkout@/i, name);
    }
    const checkoutCount = (source.match(/uses:\s*actions\/checkout@/gi) ?? []).length;
    const disabledCredentialCount =
      (source.match(/persist-credentials:\s*false/gi) ?? []).length;
    assert.equal(disabledCredentialCount, checkoutCount, `${name}: checkout credentials persist`);
  }
});
