import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = new URL(
  "../../../../.github/workflows/enterprise-refactor-ci.yml",
  import.meta.url
);
const recoveryTest = new URL("./postgres15-recovery.integration.mjs", import.meta.url);

test("recovery CI covers the published PostgreSQL 15.1 baseline and PostgreSQL 16", async () => {
  const [workflowSource, recoverySource] = await Promise.all([
    readFile(workflow, "utf8"),
    readFile(recoveryTest, "utf8")
  ]);

  assert.match(workflowSource, /image: supabase\/postgres:15\.1\.1\.78/);
  assert.match(workflowSource, /image: postgres:16/);
  assert.match(
    workflowSource,
    /HRB_EXPECTED_PG_VERSION: \$\{\{ matrix\.expected_version \}\}/
  );
  assert.match(
    recoverySource,
    /expectedServerVersion = process\.env\.HRB_EXPECTED_PG_VERSION \?\? "15\.1"/
  );
  assert.doesNotMatch(recoverySource, /PostgreSQL\\\) 15\\\.1/);
});
