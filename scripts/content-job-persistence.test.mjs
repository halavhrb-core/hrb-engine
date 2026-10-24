import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../drizzle/0072_content_production_jobs.sql", import.meta.url), "utf8");
const store = readFileSync(new URL("../server/services/contentJobStore.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../drizzle/content-production-schema.ts", import.meta.url), "utf8");
const drizzleConfig = readFileSync(new URL("../drizzle.config.ts", import.meta.url), "utf8");
const integration = readFileSync(new URL("../server/services/contentJobStore.integration.test.ts", import.meta.url), "utf8");

test("migration is transactional and additive", () => {
  assert.match(migration, /\bBEGIN;/);
  assert.match(migration, /\bCOMMIT;/);
  assert.doesNotMatch(migration, /\b(?:DROP TABLE|TRUNCATE|DELETE FROM|ALTER TYPE)\b/i);
});

test("job, stage-run and immutable event tables are present", () => {
  for (const table of ["content_jobs", "content_stage_runs", "content_job_events"]) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS " + table));
    assert.match(schema, new RegExp('"' + table + '"'));
  }
  assert.match(migration, /content_job_events_immutable/);
  assert.match(migration, /BEFORE UPDATE OR DELETE/);
});

test("the additive schema is included in Drizzle generation", () => {
  assert.match(drizzleConfig, /content-production-schema\.ts/);
  assert.match(drizzleConfig, /schema\.ts/);
});

test("tenant boundaries cover identities, foreign keys and reads", () => {
  assert.match(migration, /UNIQUE \(tenant_id, idempotency_key\)/);
  assert.match(migration, /FOREIGN KEY \(tenant_id, job_id\)/);
  const jobFilters = store.match(/tenant_id = \$\{input\.tenantId\}/g) ?? [];
  assert.ok(jobFilters.length >= 10);
});

test("lease claim and heartbeat fail closed", () => {
  assert.match(store, /lease_expires_at <= NOW\(\)/);
  assert.match(store, /lease_token = \$\{input\.leaseToken\}/);
  assert.match(store, /lease_expires_at > NOW\(\)/);
  assert.match(store, /CONTENT_JOB_HEARTBEAT_REJECTED/);
});

test("job and stage idempotency are independently enforced", () => {
  assert.match(migration, /content_jobs_tenant_idempotency_uq/);
  assert.match(migration, /content_stage_runs_idempotency_uq/);
  assert.match(store, /CONTENT_JOB_PIPELINE_VERSION_CONFLICT/);
  assert.match(store, /CONTENT_STAGE_IDEMPOTENCY_CONFLICT/);
});

test("only one active or successful attempt exists per stage", () => {
  assert.match(migration, /content_stage_runs_one_active_or_success_idx/);
  assert.match(migration, /WHERE status IN \('RUNNING','SUCCEEDED'\)/);
});

test("owner approval remains mandatory before publish draft", () => {
  assert.match(store, /export async function approveContentJobForPublish/);
  assert.match(store, /job\.approved_at !== null/);
  assert.match(store, /status = 'REVIEW_REQUIRED' AND approved_at IS NOT NULL/);
  assert.match(migration, /content_jobs_approval_shape_check/);
  assert.match(store, /'OWNER_APPROVED'/);
  assert.doesNotMatch(store, /webhook|https?:\/\//i);
});

test("cost and result updates occur in the stage completion transaction", () => {
  assert.match(store, /cost_micros = cost_micros \+ \$\{input\.costMicros\}/);
  assert.match(store, /STAGE_FINISHED/);
  assert.match(store, /db\.transaction/);
});

test("source contains no credential or provider call", () => {
  const combined = migration + "\n" + store + "\n" + schema;
  assert.doesNotMatch(combined, /fetch\(|axios|api[_-]?key|bearer|secret|mysql/i);
});

test("live PostgreSQL gate covers restart, tenants, owner approval and all nine stages", () => {
  assert.match(integration, /describeDb\("CP-03 content jobs — live disposable PostgreSQL"/);
  assert.match(integration, /reclaims an expired lease after a simulated worker restart/);
  assert.match(integration, /tenantId: tenantB, jobId: jobA/);
  assert.match(integration, /CONTENT_JOB_APPROVAL_CONFLICT/);
  assert.match(integration, /count: 9, distinct_count: 9/);
  assert.match(integration, /count: 20/);
  assert.match(integration, /UPDATE content_job_events SET event_type = 'MUTATED'/);
});
