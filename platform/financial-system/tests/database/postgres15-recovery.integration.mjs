import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import test from "node:test";

const containerId = process.env.HRB_PG_CONTAINER_ID;
const databaseUser = "postgres";
const sourceDatabase = "hrb_financial_source";
const restoredDatabase = "hrb_financial_restore";
const legacyProbeDatabase = "hrb_financial_legacy_probe";
const archivePath = "/tmp/hrb-financial-system.dump";
const migrations = new URL("../../infrastructure/database/migrations/", import.meta.url);
const legacyMigrationRef = process.env.HRB_LEGACY_MIGRATION_REF;
const expectedServerVersion = process.env.HRB_EXPECTED_PG_VERSION ?? "15.1";
const escapedExpectedServerVersion = expectedServerVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const expectedServerVersionPattern = new RegExp(
  `^${escapedExpectedServerVersion}(?:\\D|$)`
);
const ids = Object.freeze({
  tenant: "00000000-0000-4000-8000-000000000001",
  entity: "10000000-0000-4000-8000-000000000001",
  branchA: "20000000-0000-4000-8000-000000000001",
  branchB: "20000000-0000-4000-8000-000000000002",
  initiator: "30000000-0000-4000-8000-000000000001",
  approver: "30000000-0000-4000-8000-000000000002",
  financeManager: "30000000-0000-4000-8000-000000000003",
  deliveryReviewer: "30000000-0000-4000-8000-000000000004",
  tenantAdmin: "30000000-0000-4000-8000-000000000005",
  period: "40000000-0000-4000-8000-000000000001",
  cash: "50000000-0000-4000-8000-000000000001",
  revenue: "50000000-0000-4000-8000-000000000002",
  original: "60000000-0000-4000-8000-000000000001",
  badReversal: "60000000-0000-4000-8000-000000000002",
  reversal: "60000000-0000-4000-8000-000000000003",
  branchBEntry: "60000000-0000-4000-8000-000000000004",
  approvalProbe: "60000000-0000-4000-8000-000000000005",
  badDate: "60000000-0000-4000-8000-000000000006",
  unauthorizedDraft: "60000000-0000-4000-8000-000000000007",
  evidence: "70000000-0000-4000-8000-000000000001",
  deliveryEvidence: "70000000-0000-4000-8000-000000000002",
  audit: "80000000-0000-4000-8000-000000000001",
  lease: "90000000-0000-4000-8000-000000000001",
  proposal: "90000000-0000-4000-8000-000000000002",
  zatcaIntent: "90000000-0000-4000-8000-000000000003",
  guaranteeRule: "91000000-0000-4000-8000-000000000001",
  guaranteePolicy: "92000000-0000-4000-8000-000000000001",
  guaranteeBank: "92000000-0000-4000-8000-000000000002",
  guaranteeUnapprovedBank: "92000000-0000-4000-8000-000000000003",
  guaranteeDecision: "93000000-0000-4000-8000-000000000001",
  guaranteeRejectedDecision: "93000000-0000-4000-8000-000000000002",
  guaranteeUnapprovedIssuerDecision: "93000000-0000-4000-8000-000000000003"
});

function runInContainer(command, args = [], options = {}) {
  assert.ok(containerId, "HRB_PG_CONTAINER_ID must identify the PostgreSQL service container");
  const dockerArgs = ["exec"];
  if (options.input !== undefined) dockerArgs.push("--interactive");
  dockerArgs.push(containerId, command, ...args);
  const result = spawnSync("docker", dockerArgs, {
    encoding: "utf8",
    input: options.input,
    maxBuffer: 16 * 1024 * 1024
  });
  assert.equal(
    result.status,
    0,
    [command, ...args, result.stdout, result.stderr].filter(Boolean).join("\n")
  );
  return result.stdout.trim();
}

function query(database, sql) {
  return runInContainer("psql", [
    "--no-psqlrc",
    "--quiet",
    "--set",
    "ON_ERROR_STOP=1",
    "--username",
    databaseUser,
    "--dbname",
    database,
    "--tuples-only",
    "--no-align",
    "--command",
    sql
  ]);
}

function executeSql(database, sql) {
  return runInContainer(
    "psql",
    [
      "--no-psqlrc",
      "--quiet",
      "--set",
      "ON_ERROR_STOP=1",
      "--username",
      databaseUser,
      "--dbname",
      database
    ],
    { input: sql }
  );
}

function expectSqlFailure(database, sql, message) {
  assert.ok(containerId, "HRB_PG_CONTAINER_ID must identify the PostgreSQL service container");
  const result = spawnSync(
    "docker",
    [
      "exec",
      "--interactive",
      containerId,
      "psql",
      "--no-psqlrc",
      "--quiet",
      "--set",
      "ON_ERROR_STOP=1",
      "--username",
      databaseUser,
      "--dbname",
      database
    ],
    {
      encoding: "utf8",
      input: sql,
      maxBuffer: 16 * 1024 * 1024
    }
  );
  assert.notEqual(result.status, 0, "SQL operation unexpectedly succeeded");
  assert.match(`${result.stdout}\n${result.stderr}`, message);
}

function createEmptyDatabase(name) {
  runInContainer("createdb", [
    "--username",
    databaseUser,
    "--template",
    "template0",
    "--encoding",
    "UTF8",
    name
  ]);
}

function canonicalSchema(database) {
  const dump = runInContainer("pg_dump", [
    "--username",
    databaseUser,
    "--dbname",
    database,
    "--schema-only",
    "--no-owner",
    "--no-privileges"
  ]);
  return dump
    .replace(/^-- Dumped from database version .*$/gm, "")
    .replace(/^-- Dumped by pg_dump version .*$/gm, "")
    .replace(/^\\restrict \S+$/gm, "\\restrict TOKEN")
    .replace(/^\\unrestrict \S+$/gm, "\\unrestrict TOKEN")
    .trim();
}

function canonicalData(database) {
  return runInContainer("pg_dump", [
    "--username",
    databaseUser,
    "--dbname",
    database,
    "--data-only",
    "--no-owner",
    "--no-privileges"
  ])
    .replace(/^-- Dumped from database version .*$/gm, "")
    .replace(/^-- Dumped by pg_dump version .*$/gm, "")
    .replace(/^\\restrict \S+$/gm, "\\restrict TOKEN")
    .replace(/^\\unrestrict \S+$/gm, "\\unrestrict TOKEN")
    .trim();
}

function catalogCounts(database) {
  return query(
    database,
    `SELECT concat_ws('|',
      (SELECT count(*) FROM pg_tables WHERE schemaname = 'public'),
      (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'),
      (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal),
      (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'app'),
      (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity)
    );`
  );
}

function tableRowCounts(database, tableNames) {
  return Object.fromEntries(
    tableNames.map((tableName) => [
      tableName,
      Number(query(database, `SELECT count(*) FROM public."${tableName}";`))
    ])
  );
}

function asActor(database, actorId, sql) {
  return executeSql(
    database,
    `BEGIN;
     SELECT set_config('app.actor_id', '${actorId}', true);
     ${sql}
     COMMIT;`
  );
}

function asScopedActor(database, actorId, branchId, sql) {
  return executeSql(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${branchId}', true);
     SELECT set_config('app.actor_id', '${actorId}', true);
     ${sql}
     COMMIT;`
  );
}

function readLegacyMigration(name) {
  assert.ok(legacyMigrationRef, "HRB_LEGACY_MIGRATION_REF must identify the published v6 baseline");
  const result = spawnSync(
    "git",
    [
      "show",
      `${legacyMigrationRef}:platform/financial-system/infrastructure/database/migrations/${name}`
    ],
    {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    }
  );
  assert.equal(result.status, 0, `${name}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

function populateRecoveryProbe(database) {
  executeSql(
    database,
    `BEGIN;
     INSERT INTO organizations (id, legal_name, base_currency)
       VALUES ('${ids.tenant}', 'CI recovery tenant', 'SAR');
     INSERT INTO legal_entities (id, tenant_id, code, legal_name, base_currency, status)
       VALUES ('${ids.entity}', '${ids.tenant}', 'CI-ENTITY', 'CI recovery entity', 'SAR', 'active');
     INSERT INTO branches (id, tenant_id, legal_entity_id, code, name, status)
       VALUES
         ('${ids.branchA}', '${ids.tenant}', '${ids.entity}', 'CI-A', 'CI branch A', 'active'),
         ('${ids.branchB}', '${ids.tenant}', '${ids.entity}', 'CI-B', 'CI branch B', 'active');
     INSERT INTO users (id, tenant_id, subject, status)
       VALUES
         ('${ids.initiator}', '${ids.tenant}', 'ci-initiator', 'active'),
         ('${ids.approver}', '${ids.tenant}', 'ci-approver', 'active'),
         ('${ids.financeManager}', '${ids.tenant}', 'ci-finance-manager', 'active'),
         ('${ids.deliveryReviewer}', '${ids.tenant}', 'ci-delivery-reviewer', 'active'),
         ('${ids.tenantAdmin}', '${ids.tenant}', 'ci-tenant-admin', 'active');
     INSERT INTO role_assignments (tenant_id, user_id, role)
       VALUES
         ('${ids.tenant}', '${ids.initiator}', 'accountant'),
         ('${ids.tenant}', '${ids.approver}', 'approver'),
         ('${ids.tenant}', '${ids.financeManager}', 'finance_manager'),
         ('${ids.tenant}', '${ids.deliveryReviewer}', 'approver'),
         ('${ids.tenant}', '${ids.tenantAdmin}', 'tenant_admin');
     INSERT INTO role_scopes (
       tenant_id, user_id, role, legal_entity_id, branch_id, scope_type
     ) VALUES
         ('${ids.tenant}', '${ids.initiator}', 'accountant', '${ids.entity}', '${ids.branchA}', 'branch'),
         ('${ids.tenant}', '${ids.initiator}', 'accountant', '${ids.entity}', '${ids.branchB}', 'branch'),
         ('${ids.tenant}', '${ids.approver}', 'approver', '${ids.entity}', '${ids.branchA}', 'branch'),
         ('${ids.tenant}', '${ids.financeManager}', 'finance_manager', '${ids.entity}', '${ids.branchA}', 'branch'),
         ('${ids.tenant}', '${ids.deliveryReviewer}', 'approver', '${ids.entity}', '${ids.branchA}', 'branch'),
         ('${ids.tenant}', '${ids.financeManager}', 'finance_manager', '${ids.entity}', NULL, 'legal_entity'),
         ('${ids.tenant}', '${ids.deliveryReviewer}', 'approver', '${ids.entity}', NULL, 'legal_entity'),
         ('${ids.tenant}', '${ids.tenantAdmin}', 'tenant_admin', '${ids.entity}', NULL, 'legal_entity');
     INSERT INTO accounting_periods (
       id, tenant_id, legal_entity_id, starts_on, ends_on, status
     ) VALUES (
       '${ids.period}', '${ids.tenant}', '${ids.entity}', DATE '2026-01-01', DATE '2026-12-31', 'open'
     );
     INSERT INTO accounts (
       id, tenant_id, legal_entity_id, code, name, kind, active, is_contra,
       normal_balance, posting_allowed
     ) VALUES
         ('${ids.cash}', '${ids.tenant}', '${ids.entity}', '1100', 'CI cash', 'asset', true, false, 'debit', true),
         ('${ids.revenue}', '${ids.tenant}', '${ids.entity}', '4100', 'CI revenue', 'revenue', true, false, 'credit', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reason
     ) VALUES (
       '${ids.original}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.period}', 'draft', DATE '2026-02-01', 'CI original entry',
       '${ids.initiator}', 'manual', 'CI recovery verification'
     );
     INSERT INTO journal_lines (
       tenant_id, legal_entity_id, branch_id, entry_id, account_id, currency,
       debit_minor, credit_minor
     ) VALUES
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.original}', '${ids.cash}', 'SAR', 10000, 0),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.original}', '${ids.revenue}', 'SAR', 0, 10000);
     COMMIT;`
  );

  asActor(
    database,
    ids.initiator,
    `INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.original}',
       '${ids.initiator}', 'submit'
     );
     UPDATE journal_entries SET status = 'submitted' WHERE id = '${ids.original}';`
  );
  asActor(
    database,
    ids.approver,
    `INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.original}',
       '${ids.approver}', 'approve'
     );
     UPDATE journal_entries SET status = 'approved' WHERE id = '${ids.original}';`
  );
  asActor(
    database,
    ids.financeManager,
    `UPDATE journal_entries
     SET status = 'posted', posted_at = clock_timestamp()
     WHERE id = '${ids.original}';`
  );

  asActor(
    database,
    ids.initiator,
    `INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reason, reversal_of_id
     ) VALUES (
       '${ids.badReversal}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.period}', 'draft', DATE '2026-02-02', 'CI invalid reversal probe',
       '${ids.initiator}', 'adjustment', 'CI must fail closed', '${ids.original}'
     );
     INSERT INTO journal_lines (
       tenant_id, legal_entity_id, branch_id, entry_id, account_id, currency,
       debit_minor, credit_minor
     ) VALUES
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badReversal}', '${ids.cash}', 'SAR', 10000, 0),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badReversal}', '${ids.revenue}', 'SAR', 0, 10000);`
  );
  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badReversal}',
       '${ids.initiator}', 'submit'
     );
     UPDATE journal_entries SET status = 'submitted' WHERE id = '${ids.badReversal}';
     COMMIT;`,
    /reversal lines must exactly invert the original journal entry/i
  );

  asActor(
    database,
    ids.initiator,
    `INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reason, reversal_of_id
     ) VALUES (
       '${ids.reversal}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.period}', 'draft', DATE '2026-02-03', 'CI valid reversal',
       '${ids.initiator}', 'adjustment', 'CI recovery verification', '${ids.original}'
     );
     INSERT INTO journal_lines (
       tenant_id, legal_entity_id, branch_id, entry_id, account_id, currency,
       debit_minor, credit_minor
     ) VALUES
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.reversal}', '${ids.cash}', 'SAR', 0, 10000),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.reversal}', '${ids.revenue}', 'SAR', 10000, 0);`
  );
  asActor(
    database,
    ids.initiator,
    `INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.reversal}',
       '${ids.initiator}', 'submit'
     );
     UPDATE journal_entries SET status = 'submitted' WHERE id = '${ids.reversal}';`
  );
  asActor(
    database,
    ids.approver,
    `INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.reversal}',
       '${ids.approver}', 'approve'
     );
     UPDATE journal_entries SET status = 'approved' WHERE id = '${ids.reversal}';`
  );
  asActor(
    database,
    ids.financeManager,
    `UPDATE journal_entries
     SET status = 'posted', posted_at = clock_timestamp()
     WHERE id = '${ids.reversal}';`
  );
  assert.equal(
    query(database, `SELECT status FROM journal_entries WHERE id = '${ids.original}';`),
    "reversed"
  );

  asActor(
    database,
    ids.initiator,
    `INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reason
     ) VALUES
       (
         '${ids.branchBEntry}', '${ids.tenant}', '${ids.entity}', '${ids.branchB}',
         '${ids.period}', 'draft', DATE '2026-02-04', 'CI branch isolation probe',
         '${ids.initiator}', 'manual', 'CI branch isolation verification'
       ),
       (
         '${ids.approvalProbe}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         '${ids.period}', 'draft', DATE '2026-02-05', 'CI approval identity probe',
         '${ids.initiator}', 'manual', 'CI approval identity verification'
       ),
       (
         '${ids.badDate}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         '${ids.period}', 'draft', DATE '2027-01-01', 'CI period boundary probe',
         '${ids.initiator}', 'manual', 'CI period boundary verification'
       );
     INSERT INTO journal_lines (
       tenant_id, legal_entity_id, branch_id, entry_id, account_id, currency,
       debit_minor, credit_minor
     ) VALUES
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.approvalProbe}', '${ids.cash}', 'SAR', 20000, 0),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.approvalProbe}', '${ids.revenue}', 'SAR', 0, 20000),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badDate}', '${ids.cash}', 'SAR', 30000, 0),
         ('${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badDate}', '${ids.revenue}', 'SAR', 0, 30000);`
  );
  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.actor_id', '${ids.financeManager}', true);
     INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reason
     ) VALUES (
       '${ids.unauthorizedDraft}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.period}', 'draft', DATE '2026-02-06', 'CI unauthorized draft probe',
       '${ids.financeManager}', 'manual', 'CI authorization verification'
     );
     COMMIT;`,
    /journal initiator lacks the accountant role and financial scope/i
  );
  asActor(
    database,
    ids.initiator,
    `INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.approvalProbe}',
       '${ids.initiator}', 'submit'
     );
     UPDATE journal_entries SET status = 'submitted' WHERE id = '${ids.approvalProbe}';`
  );
  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.actor_id', '${ids.approver}', true);
     INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.approvalProbe}',
       '${ids.financeManager}', 'approve'
     );
     COMMIT;`,
    /approval actor must match the authenticated database actor/i
  );
  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO approval_actions (
       tenant_id, legal_entity_id, branch_id, entry_id, actor_id, action
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badDate}',
       '${ids.initiator}', 'submit'
     );
     UPDATE journal_entries SET status = 'submitted' WHERE id = '${ids.badDate}';
     COMMIT;`,
    /journal date is outside its accounting period/i
  );

  executeSql(
    database,
    `INSERT INTO financial_evidence (
       id, tenant_id, legal_entity_id, branch_id, document_type, source_reference,
       storage_key, content_sha256, version, extraction_status
     ) VALUES (
       '${ids.evidence}', '${ids.tenant}', '${ids.entity}', '${ids.branchB}',
       'attachment', 'CI-EVIDENCE', 'ci/recovery/evidence',
       repeat('a', 64), 1, 'verified'
     );`
  );
  expectSqlFailure(
    database,
    `INSERT INTO journal_evidence_links (
       tenant_id, legal_entity_id, branch_id, entry_id, evidence_id, relationship
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.badDate}',
       '${ids.evidence}', 'support'
     );`,
    /journal evidence scope must match the journal branch/i
  );

  asScopedActor(
    database,
    ids.approver,
    ids.branchA,
    `INSERT INTO audit_log (
       id, tenant_id, legal_entity_id, branch_id, sequence, actor_id, action,
       resource_type, resource_id, occurred_at, details, previous_hash, hash
     ) VALUES (
       '${ids.audit}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}', 0,
       '${ids.approver}', 'ci.recovery.audit', 'journal_entry', '${ids.original}',
       clock_timestamp(), '{"probe":"recovery"}'::jsonb, '', ''
     );`
  );

  executeSql(
    database,
    `CREATE ROLE hrb_rls_probe NOLOGIN;
     GRANT USAGE ON SCHEMA public, app TO hrb_rls_probe;
     GRANT SELECT ON ALL TABLES IN SCHEMA public TO hrb_rls_probe;
     GRANT INSERT ON role_scopes, audit_log TO hrb_rls_probe;`
  );
}

function populatePublishedV6Probe(database) {
  executeSql(
    database,
    `INSERT INTO organizations (id, legal_name, base_currency)
       VALUES ('${ids.tenant}', 'CI published v6 tenant', 'SAR');
     INSERT INTO legal_entities (id, tenant_id, code, legal_name, base_currency, status)
       VALUES ('${ids.entity}', '${ids.tenant}', 'CI-V6', 'CI published v6 entity', 'SAR', 'active');
     INSERT INTO branches (id, tenant_id, legal_entity_id, code, name, status)
       VALUES ('${ids.branchA}', '${ids.tenant}', '${ids.entity}', 'CI-A', 'CI branch A', 'active');
     INSERT INTO users (id, tenant_id, subject, status)
       VALUES
         ('${ids.initiator}', '${ids.tenant}', 'ci-v6-initiator', 'active'),
         ('${ids.approver}', '${ids.tenant}', 'ci-v6-approver', 'active');
     INSERT INTO role_assignments (tenant_id, user_id, role)
       VALUES
         ('${ids.tenant}', '${ids.initiator}', 'accountant'),
         ('${ids.tenant}', '${ids.approver}', 'approver');
     INSERT INTO role_scopes (
       tenant_id, user_id, role, legal_entity_id, branch_id, scope_type
     ) VALUES
         ('${ids.tenant}', '${ids.initiator}', 'accountant', '${ids.entity}', '${ids.branchA}', 'branch'),
         ('${ids.tenant}', '${ids.approver}', 'approver', '${ids.entity}', '${ids.branchA}', 'branch');
     INSERT INTO accounting_periods (
       id, tenant_id, legal_entity_id, starts_on, ends_on, status
     ) VALUES (
       '${ids.period}', '${ids.tenant}', '${ids.entity}', DATE '2026-01-01', DATE '2026-12-31', 'open'
     );
     INSERT INTO accounts (
       id, tenant_id, legal_entity_id, code, name, kind, active, is_contra,
       normal_balance, posting_allowed
     ) VALUES
         ('${ids.cash}', '${ids.tenant}', '${ids.entity}', '1100', 'CI v6 cash', 'asset', true, false, 'debit', true),
         ('${ids.revenue}', '${ids.tenant}', '${ids.entity}', '4100', 'CI v6 revenue', 'revenue', true, false, 'credit', true);
     INSERT INTO journal_entries (
       id, tenant_id, legal_entity_id, branch_id, period_id, status, occurred_on,
       description, initiator_id, source_type, source_reference
     ) VALUES (
       '${ids.original}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.period}', 'draft', DATE '2026-03-01', 'CI published v6 journal',
       '${ids.initiator}', 'document', 'CI-V6-EVIDENCE'
     );
     INSERT INTO financial_evidence (
       id, tenant_id, legal_entity_id, branch_id, document_type, source_reference,
       storage_key, content_sha256, version, extraction_status
     ) VALUES (
       '${ids.evidence}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'attachment', 'CI-V6-EVIDENCE', 'ci/v6/evidence',
       repeat('b', 64), 1, 'verified'
     );
     INSERT INTO journal_evidence_links (
       tenant_id, legal_entity_id, entry_id, evidence_id, relationship
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.original}', '${ids.evidence}', 'source'
     );
     INSERT INTO audit_log (
       id, tenant_id, legal_entity_id, branch_id, sequence, actor_id, action,
       resource_type, resource_id, occurred_at, details, previous_hash, hash
     ) VALUES (
       '${ids.audit}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}', 0,
       '${ids.initiator}', 'ci.v6.audit', 'journal_entry', '${ids.original}',
       clock_timestamp(), '{"probe":"published-v6"}'::jsonb, '', ''
     );`
  );
}

function exerciseDeliveryPackages(database) {
  executeSql(
    database,
    `INSERT INTO financial_evidence (
       id, tenant_id, legal_entity_id, branch_id, document_type, source_reference,
       storage_key, content_sha256, version, extraction_status
     ) VALUES (
       '${ids.deliveryEvidence}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'invoice', 'CI-DELIVERY-EVIDENCE', 'ci/delivery/evidence',
       repeat('c', 64), 1, 'verified'
     );`
  );

  asScopedActor(
    database,
    ids.initiator,
    ids.branchA,
    `INSERT INTO lease_measurements (
       id, tenant_id, legal_entity_id, branch_id, currency, payments_minor,
       periodic_rate_ppm, liability_initial_minor, rou_carrying_minor,
       rule_set_version, created_by_actor_id
     ) VALUES (
       '${ids.lease}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'SAR', ARRAY[10000, 10000], 100000, 17355, 17355,
       'ci-ifrs16-1', '${ids.initiator}'
     );
     INSERT INTO lease_amortization_lines (
       tenant_id, legal_entity_id, branch_id, measurement_id, period_index,
       opening_liability_minor, interest_minor, payment_minor, closing_liability_minor
     ) VALUES
       (
         '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.lease}',
         1, 17355, 1736, 10000, 9091
       ),
       (
         '${ids.tenant}', '${ids.entity}', '${ids.branchA}', '${ids.lease}',
         2, 9091, 909, 10000, 0
       );
     INSERT INTO advisory_proposals (
       id, tenant_id, legal_entity_id, branch_id, proposal_type, payload,
       data_classification, model_route, proposed_by_kind, request_actor_id
     ) VALUES (
       '${ids.proposal}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'journal-draft', '{"probe":"delivery"}'::jsonb,
       'S2', 'local', 'ai_agent', '${ids.initiator}'
     );
     INSERT INTO zatca_submission_intents (
       id, tenant_id, legal_entity_id, branch_id, evidence_id, environment,
       flow, icv, pih_base64, invoice_hash_base64, created_by_actor_id
     ) VALUES (
       '${ids.zatcaIntent}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.deliveryEvidence}', 'simulation', 'clearance', 1,
       'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
       'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
       '${ids.initiator}'
     );`
  );

  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${ids.branchA}', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     UPDATE lease_measurements
     SET status = 'approved',
         approved_by_actor_id = '${ids.initiator}',
         approved_at = clock_timestamp()
     WHERE id = '${ids.lease}';
     COMMIT;`,
    /lease measurement requires independent scoped approval/i
  );

  asScopedActor(
    database,
    ids.deliveryReviewer,
    ids.branchA,
    `UPDATE advisory_proposals
     SET status = 'reviewed',
         reviewed_by_actor_id = '${ids.deliveryReviewer}',
         reviewed_at = clock_timestamp()
     WHERE id = '${ids.proposal}';`
  );

  asScopedActor(
    database,
    ids.approver,
    ids.branchA,
    `UPDATE lease_measurements
     SET status = 'approved',
         approved_by_actor_id = '${ids.approver}',
         approved_at = clock_timestamp()
     WHERE id = '${ids.lease}';
     UPDATE advisory_proposals
     SET status = 'approved',
         approved_by_actor_id = '${ids.approver}',
         approved_at = clock_timestamp()
     WHERE id = '${ids.proposal}';`
  );

  asScopedActor(
    database,
    ids.financeManager,
    ids.branchA,
    `UPDATE advisory_proposals
     SET status = 'applied',
         applied_by_actor_id = '${ids.financeManager}',
         applied_at = clock_timestamp()
     WHERE id = '${ids.proposal}';`
  );

  asScopedActor(
    database,
    ids.initiator,
    ids.branchA,
    `UPDATE zatca_submission_intents
     SET status = 'prepared',
         qr_tlv = decode('010141', 'hex'),
         prepared_at = clock_timestamp()
     WHERE id = '${ids.zatcaIntent}';`
  );

  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${ids.branchA}', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO zatca_submission_intents (
       tenant_id, legal_entity_id, branch_id, evidence_id, environment,
       flow, icv, pih_base64, invoice_hash_base64, created_by_actor_id
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       '${ids.deliveryEvidence}', 'production', 'clearance', 2,
       'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
       'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
       '${ids.initiator}'
     );
     COMMIT;`,
    /production ZATCA activation requires a separate owner-approved migration/i
  );
}

function exerciseGuaranteeFoundation(database) {
  asScopedActor(
    database,
    ids.financeManager,
    ids.branchA,
    `INSERT INTO guarantee_rule_sets (
       id, tenant_id, legal_entity_id, version, effective_on, currency,
       policy_limit_minor, tier2_from_minor, tier3_from_minor, elevated_goods,
       premium_rates_ppm, domestic_route_factor_ppm,
       cross_border_route_factor_ppm, telematics_discount_ppm,
       created_by_actor_id
     ) VALUES (
       '${ids.guaranteeRule}', '${ids.tenant}', '${ids.entity}',
       'ci-guarantee-1', DATE '2026-01-01', 'SAR',
       100000000, 5000000, 25000000, ARRAY['pharma', 'high_value'],
       '{"general":5000,"high_value":10000}'::jsonb,
       1000000, 1250000, 100000, '${ids.financeManager}'
     );`
  );

  asScopedActor(
    database,
    ids.deliveryReviewer,
    ids.branchA,
    `UPDATE guarantee_rule_sets
     SET status = 'approved',
         approved_by_actor_id = '${ids.deliveryReviewer}',
         approved_at = clock_timestamp()
     WHERE id = '${ids.guaranteeRule}';`
  );

  asScopedActor(
    database,
    ids.initiator,
    ids.branchA,
    `INSERT INTO guarantee_instruments (
       id, tenant_id, legal_entity_id, branch_id, kind, reference, currency,
       issuer_approved, coverage_limit_minor, valid_from, valid_to, covered_goods,
       covers_cross_border, reefer_breakdown_clause, created_by_actor_id
     ) VALUES
       (
         '${ids.guaranteePolicy}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         'open_cargo_policy', 'CI-POLICY', 'SAR', true, 100000000,
         DATE '2026-01-01', DATE '2026-12-31',
         ARRAY['general', 'perishable', 'pharma', 'high_value'],
         true, true, '${ids.initiator}'
       ),
       (
         '${ids.guaranteeBank}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         'bank_guarantee', 'CI-BANK', 'SAR', true, 40000000,
         DATE '2026-01-01', DATE '2026-12-31', '{}'::text[],
         false, false, '${ids.initiator}'
       ),
       (
         '${ids.guaranteeUnapprovedBank}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         'bank_guarantee', 'CI-BANK-UNAPPROVED', 'SAR', false, 40000000,
         DATE '2026-01-01', DATE '2026-12-31', '{}'::text[],
         false, false, '${ids.initiator}'
       );`
  );

  asScopedActor(
    database,
    ids.approver,
    ids.branchA,
    `UPDATE guarantee_instruments
     SET status = 'verified',
         verified_by_actor_id = '${ids.approver}',
         verified_at = clock_timestamp()
     WHERE id IN (
       '${ids.guaranteePolicy}',
       '${ids.guaranteeBank}',
       '${ids.guaranteeUnapprovedBank}'
     );`
  );

  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${ids.branchA}', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO guarantee_decisions (
       id, tenant_id, legal_entity_id, branch_id, shipment_reference,
       evaluation_sequence, ship_date, declared_value_minor, currency,
       goods_class, cross_border, reefer_required, signature_level,
       sensor_check_passed, electronic_seal_verified, rule_set_id, tier,
       instrument_ids, tenant_admin_approval_actor_id,
       finance_manager_approval_actor_id, approved, reason_codes,
       created_by_actor_id
     ) VALUES (
       '${ids.guaranteeDecision}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'CI-SHIPMENT-1', 1, DATE '2026-07-29', 140000000, 'SAR',
       'high_value', false, false, 'qualified', true, true,
       '${ids.guaranteeRule}', 'T4_BEYOND_POLICY',
       ARRAY['${ids.guaranteePolicy}'::uuid],
       '${ids.tenantAdmin}', '${ids.financeManager}', true, '{}'::text[],
       '${ids.initiator}'
     );
     COMMIT;`,
    /approved tier four guarantee requires verified base and excess coverage/i
  );

  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${ids.branchA}', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     INSERT INTO guarantee_decisions (
       id, tenant_id, legal_entity_id, branch_id, shipment_reference,
       evaluation_sequence, ship_date, declared_value_minor, currency,
       goods_class, cross_border, reefer_required, signature_level,
       sensor_check_passed, electronic_seal_verified, rule_set_id, tier,
       instrument_ids, tenant_admin_approval_actor_id,
       finance_manager_approval_actor_id, approved, reason_codes,
       created_by_actor_id
     ) VALUES (
       '${ids.guaranteeUnapprovedIssuerDecision}',
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'CI-SHIPMENT-UNAPPROVED-ISSUER', 1, DATE '2026-07-29',
       140000000, 'SAR', 'high_value', false, false, 'qualified', true, true,
       '${ids.guaranteeRule}', 'T4_BEYOND_POLICY',
       ARRAY[
         '${ids.guaranteePolicy}'::uuid,
         '${ids.guaranteeUnapprovedBank}'::uuid
       ],
       '${ids.tenantAdmin}', '${ids.financeManager}', true, '{}'::text[],
       '${ids.initiator}'
     );
     COMMIT;`,
    /approved tier four guarantee requires verified base and excess coverage/i
  );

  asScopedActor(
    database,
    ids.initiator,
    ids.branchA,
    `INSERT INTO guarantee_decisions (
       id, tenant_id, legal_entity_id, branch_id, shipment_reference,
       evaluation_sequence, ship_date, declared_value_minor, currency,
       goods_class, cross_border, reefer_required, signature_level,
       sensor_check_passed, electronic_seal_verified, rule_set_id, tier,
       instrument_ids, tenant_admin_approval_actor_id,
       finance_manager_approval_actor_id, approved, reason_codes,
       premium_estimate_minor, created_by_actor_id
     ) VALUES
       (
         '${ids.guaranteeDecision}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         'CI-SHIPMENT-1', 1, DATE '2026-07-29', 140000000, 'SAR',
         'high_value', false, false, 'qualified', true, true,
         '${ids.guaranteeRule}', 'T4_BEYOND_POLICY',
         ARRAY['${ids.guaranteePolicy}'::uuid, '${ids.guaranteeBank}'::uuid],
         '${ids.tenantAdmin}', '${ids.financeManager}', true, '{}'::text[],
         1400000, '${ids.initiator}'
       ),
       (
         '${ids.guaranteeRejectedDecision}', '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
         'CI-SHIPMENT-1', 2, DATE '2026-07-29', 140000000, 'USD',
         'high_value', false, false, 'qualified', true, true,
         '${ids.guaranteeRule}', 'T4_BEYOND_POLICY', '{}'::uuid[],
         NULL, NULL, false, ARRAY['RULE_CURRENCY_MISMATCH'],
         NULL, '${ids.initiator}'
       );`
  );

  expectSqlFailure(
    database,
    `BEGIN;
     SELECT set_config('app.tenant_id', '${ids.tenant}', true);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', true);
     SELECT set_config('app.branch_id', '${ids.branchA}', true);
     SELECT set_config('app.actor_id', '${ids.initiator}', true);
     UPDATE guarantee_decisions
     SET reason_codes = ARRAY['DUAL_APPROVAL_REQUIRED']
     WHERE id = '${ids.guaranteeDecision}';
     COMMIT;`,
    /guarantee decisions are append-only/i
  );
}

function rlsEntryCount(database, branchId) {
  return query(
    database,
    `SET ROLE hrb_rls_probe;
     WITH context AS MATERIALIZED (
       SELECT
         set_config('app.tenant_id', '${ids.tenant}', false),
         set_config('app.legal_entity_id', '${ids.entity}', false),
         set_config('app.branch_id', '${branchId}', false),
         set_config('app.actor_id', '${ids.approver}', false)
     )
     SELECT count(*) FROM journal_entries, context;`
  );
}

function rlsReceiptCount(database, actorId, branchId) {
  return query(
    database,
    `SET ROLE hrb_rls_probe;
     WITH context AS MATERIALIZED (
       SELECT
         set_config('app.tenant_id', '${ids.tenant}', false),
         set_config('app.legal_entity_id', '${ids.entity}', false),
         set_config('app.branch_id', '${branchId}', false),
         set_config('app.actor_id', '${actorId}', false)
     )
     SELECT count(*) FROM accounting_command_receipts, context;`
  );
}

test(`PostgreSQL ${expectedServerVersion} migrations survive a full custom-format backup and restore`, async () => {
  const binaryVersion = runInContainer("postgres", ["--version"]);
  assert.match(
    binaryVersion,
    new RegExp(`PostgreSQL\\) ${escapedExpectedServerVersion}(?:\\D|$)`)
  );
  assert.match(query("postgres", "SHOW server_version;"), expectedServerVersionPattern);

  createEmptyDatabase(sourceDatabase);
  const names = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  assert.deepEqual(names, [
    "0001_extensions_and_context.sql",
    "0002_core_ledger.sql",
    "0003_identity_approval_audit.sql",
    "0004_rls_and_immutability.sql",
    "0005_ledger_invariants.sql",
    "0006_multi_entity_accounting.sql",
    "0007_security_and_recovery_hardening.sql",
    "0008_delivery_package_foundations.sql",
    "0009_guarantee_risk_foundation.sql",
    "0010_accounting_api_idempotency.sql"
  ]);
  for (const name of names) {
    const sql = await readFile(new URL(name, migrations), "utf8");
    runInContainer(
      "psql",
      [
        "--no-psqlrc",
        "--set",
        "ON_ERROR_STOP=1",
        "--username",
        databaseUser,
        "--dbname",
        sourceDatabase
      ],
      { input: sql }
    );
  }

  assert.equal(catalogCounts(sourceDatabase), "23|23|22|29|23");
  const tableNames = query(
    sourceDatabase,
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
  )
    .split("\n")
    .filter(Boolean);
  for (const tableName of tableNames) {
    assert.equal(query(sourceDatabase, `SELECT count(*) FROM public."${tableName}";`), "0");
  }

  const statusConstraint = query(
    sourceDatabase,
    "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'journal_entries_status_check';"
  );
  assert.match(statusConstraint, /rejected/);
  const reversalConstraint = query(
    sourceDatabase,
    `SELECT pg_get_constraintdef(oid)
     FROM pg_constraint
     WHERE conrelid = 'public.journal_entries'::regclass
       AND contype = 'f'
       AND pg_get_constraintdef(oid) LIKE '%reversal_of_id%';`
  );
  assert.match(reversalConstraint, /FOREIGN KEY \(tenant_id, legal_entity_id, reversal_of_id\)/);
  assert.equal(
    query(
      sourceDatabase,
      "SELECT count(*) FROM pg_trigger WHERE tgname = 'approval_actions_append_only' AND NOT tgisinternal;"
    ),
    "1"
  );
  assert.equal(
    query(
      sourceDatabase,
      `SELECT count(*)
       FROM pg_constraint
       WHERE conname = 'accounting_periods_no_overlap'
         AND contype = 'x';`
    ),
    "1"
  );

  populateRecoveryProbe(sourceDatabase);
  executeSql(
    sourceDatabase,
    `INSERT INTO accounting_command_receipts (
       tenant_id, legal_entity_id, branch_id, idempotency_key, request_hash,
       command_type, actor_id, resource_id, response_status, response_body
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}',
       'ci-journal-create-0001', repeat('a', 64), 'journal.create',
       '${ids.initiator}', '${ids.original}', 201,
       jsonb_build_object('id', '${ids.original}', 'status', 'draft')
     );`
  );
  assert.equal(rlsReceiptCount(sourceDatabase, ids.initiator, ids.branchA), "1");
  assert.equal(rlsReceiptCount(sourceDatabase, ids.approver, ids.branchA), "0");
  expectSqlFailure(
    sourceDatabase,
    `UPDATE accounting_command_receipts
     SET response_status = 200
     WHERE idempotency_key = 'ci-journal-create-0001';`,
    /append-only table/i
  );
  exerciseDeliveryPackages(sourceDatabase);
  exerciseGuaranteeFoundation(sourceDatabase);
  assert.equal(
    query(sourceDatabase, `SELECT status FROM lease_measurements WHERE id = '${ids.lease}';`),
    "approved"
  );
  assert.equal(
    query(sourceDatabase, `SELECT status FROM advisory_proposals WHERE id = '${ids.proposal}';`),
    "applied"
  );
  assert.equal(
    query(
      sourceDatabase,
      `SELECT status FROM zatca_submission_intents WHERE id = '${ids.zatcaIntent}';`
    ),
    "prepared"
  );
  assert.equal(
    query(
      sourceDatabase,
      `SELECT approved::text FROM guarantee_decisions
       WHERE id = '${ids.guaranteeDecision}';`
    ),
    "true"
  );
  assert.equal(
    query(
      sourceDatabase,
      `SELECT count(*) FROM guarantee_decisions
       WHERE shipment_reference = 'CI-SHIPMENT-1';`
    ),
    "2"
  );
  const branchAEntryCount = query(
    sourceDatabase,
    `SELECT count(*) FROM journal_entries WHERE branch_id = '${ids.branchA}';`
  );
  assert.equal(rlsEntryCount(sourceDatabase, ids.branchA), branchAEntryCount);
  assert.equal(rlsEntryCount(sourceDatabase, ids.branchB), "0");
  expectSqlFailure(
    sourceDatabase,
    `SET ROLE hrb_rls_probe;
     SELECT set_config('app.tenant_id', '${ids.tenant}', false);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', false);
     SELECT set_config('app.branch_id', '${ids.branchA}', false);
     SELECT set_config('app.actor_id', '${ids.approver}', false);
     INSERT INTO role_scopes (
       tenant_id, user_id, role, legal_entity_id, branch_id, scope_type
     ) VALUES (
       '${ids.tenant}', '${ids.approver}', 'approver', '${ids.entity}', NULL, 'legal_entity'
     );`,
    /row-level security policy|permission denied/i
  );
  expectSqlFailure(
    sourceDatabase,
    `SET ROLE hrb_rls_probe;
     SELECT set_config('app.tenant_id', '${ids.tenant}', false);
     SELECT set_config('app.legal_entity_id', '${ids.entity}', false);
     SELECT set_config('app.branch_id', '${ids.branchA}', false);
     SELECT set_config('app.actor_id', '${ids.approver}', false);
     INSERT INTO audit_log (
       id, tenant_id, legal_entity_id, branch_id, sequence, actor_id, action,
       resource_type, resource_id, occurred_at, details, previous_hash, hash
     ) VALUES (
       '80000000-0000-4000-8000-000000000002',
       '${ids.tenant}', '${ids.entity}', '${ids.branchA}', 0,
       '${ids.financeManager}', 'ci.spoof.audit', 'journal_entry', '${ids.original}',
       clock_timestamp(), '{}'::jsonb, '', ''
     );`,
    /audit actor must match the authenticated database actor/i
  );
  expectSqlFailure(
    sourceDatabase,
    `INSERT INTO accounting_periods (
       tenant_id, legal_entity_id, starts_on, ends_on, status
     ) VALUES (
       '${ids.tenant}', '${ids.entity}', DATE '2026-06-01', DATE '2027-01-31', 'open'
     );`,
    /accounting_periods_no_overlap|conflicting key value violates exclusion constraint/i
  );

  const sourceRowCounts = tableRowCounts(sourceDatabase, tableNames);
  assert.ok(
    Object.values(sourceRowCounts).some((count) => count > 0),
    "Recovery verification requires transient rows"
  );
  const sourceData = canonicalData(sourceDatabase);

  runInContainer("pg_dump", [
    "--username",
    databaseUser,
    "--dbname",
    sourceDatabase,
    "--format",
    "custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    archivePath
  ]);
  assert.match(runInContainer("pg_restore", ["--list", archivePath]), /TABLE public accounts/);

  createEmptyDatabase(restoredDatabase);
  runInContainer("pg_restore", [
    "--username",
    databaseUser,
    "--dbname",
    restoredDatabase,
    "--exit-on-error",
    "--no-owner",
    "--no-privileges",
    archivePath
  ]);

  assert.equal(catalogCounts(restoredDatabase), catalogCounts(sourceDatabase));
  const sourceSchema = canonicalSchema(sourceDatabase);
  const restoredSchema = canonicalSchema(restoredDatabase);
  assert.equal(restoredSchema, sourceSchema);
  assert.deepEqual(tableRowCounts(restoredDatabase, tableNames), sourceRowCounts);
  const restoredData = canonicalData(restoredDatabase);
  assert.equal(restoredData, sourceData);
  assert.equal(
    query(restoredDatabase, `SELECT status FROM journal_entries WHERE id = '${ids.original}';`),
    "reversed"
  );

  createEmptyDatabase(legacyProbeDatabase);
  for (const name of names.slice(0, 6)) {
    executeSql(legacyProbeDatabase, readLegacyMigration(name));
  }
  populatePublishedV6Probe(legacyProbeDatabase);
  const legacyTableNames = query(
    legacyProbeDatabase,
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
  );
  const legacyCountsBefore = tableRowCounts(
    legacyProbeDatabase,
    legacyTableNames.split("\n").filter(Boolean)
  );
  for (const name of names.slice(6)) {
    executeSql(
      legacyProbeDatabase,
      await readFile(new URL(name, migrations), "utf8")
    );
  }
  assert.equal(catalogCounts(legacyProbeDatabase), catalogCounts(sourceDatabase));
  assert.equal(canonicalSchema(legacyProbeDatabase), sourceSchema);
  assert.deepEqual(
    tableRowCounts(legacyProbeDatabase, legacyTableNames.split("\n").filter(Boolean)),
    legacyCountsBefore
  );
  assert.equal(
    query(
      legacyProbeDatabase,
      `SELECT branch_id
       FROM journal_evidence_links
       WHERE entry_id = '${ids.original}' AND evidence_id = '${ids.evidence}';`
    ),
    ids.branchA
  );

  console.log(
    JSON.stringify({
      expectedServerVersion,
      server: query("postgres", "SHOW server_version;"),
      migrationCount: names.length,
      catalogCounts: catalogCounts(sourceDatabase),
      rowCounts: sourceRowCounts,
      schemaSha256: createHash("sha256").update(sourceSchema).digest("hex"),
      dataSha256: createHash("sha256").update(sourceData).digest("hex"),
      backupFormat: "custom",
      restoreVerified: true,
      branchRlsVerified: true,
      approvalIdentityVerified: true,
      auditIdentityVerified: true,
      scopeEscalationDenied: true,
      reversalSemanticsVerified: true,
      publishedV6UpgradeVerified: true,
      deliveryPackageForwardMigrationVerified: true,
      deliveryPackageLifecycleVerified: true,
      guaranteeLifecycleVerified: true,
      accountingCommandReceiptVerified: true
    })
  );
});
