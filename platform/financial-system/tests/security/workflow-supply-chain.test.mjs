import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const workflows = new URL("../../../../.github/workflows/", import.meta.url);
const deployment = new URL("../../infrastructure/deployment/", import.meta.url);

async function workflowSources() {
  const names = (await readdir(workflows))
    .filter((name) => name === "financial-system-ci.yml")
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

test("staging separates migration, API, and read-only Worker database roles", async () => {
  const compose = await readFile(new URL("compose.yaml", deployment), "utf8");
  const runner = await readFile(new URL("run-migrations.sh", deployment), "utf8");

  assert.match(compose, /POSTGRES_USER:\s*hrb_financial_owner/);
  assert.match(compose, /DATABASE_USER:\s*hrb_financial_app/);
  assert.match(compose, /DATABASE_USER:\s*hrb_financial_worker/);
  assert.match(compose, /db_owner_credential/);
  assert.match(compose, /db_app_credential/);
  assert.match(compose, /db_worker_credential/);
  assert.doesNotMatch(
    compose,
    new RegExp(`^\\s*${["POSTGRES", "PASSWORD"].join("_")}\\s*:`, "im")
  );

  assert.match(runner, /financial_schema_migrations/);
  assert.match(runner, /sha256sum/);
  assert.match(runner, /applied migration digest changed/);
  assert.match(runner, /NOSUPERUSER/);
  assert.match(runner, /NOBYPASSRLS/);
  assert.match(runner, /GRANT SELECT ON ALL TABLES IN SCHEMA public/);
  assert.match(runner, /GRANT UPDATE \(status, posted_at\) ON public\.journal_entries/);
  assert.match(runner, /database credentials must be distinct/);
  assert.match(runner, /GRANT CONNECT ON DATABASE %I TO hrb_financial_worker/);
  assert.match(runner, /REVOKE ALL ON ALL TABLES IN SCHEMA public FROM hrb_financial_worker/);
  assert.doesNotMatch(
    runner,
    /GRANT (?:SELECT|INSERT|UPDATE)[^;]* TO hrb_financial_worker/is
  );
  assert.doesNotMatch(runner, /GRANT ALL/i);
});
