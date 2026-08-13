import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
const migrations = new URL("../../infrastructure/database/migrations/", import.meta.url);
async function allSql() {
  const names = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  return { names, sql: (await Promise.all(names.map((name) => readFile(new URL(name, migrations), "utf8")))).join("\n") };
}
test("migrations are ordered and contain no data insertion", async () => {
  const { names, sql } = await allSql();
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
  assert.doesNotMatch(sql, /\bINSERT\s+INTO\b/i);
});
test("every tenant table has RLS and a tenant policy", async () => {
  const { sql } = await allSql();
  const tables = [
    "organizations", "accounting_periods", "accounts", "journal_entries", "journal_lines", "users",
    "role_assignments", "approval_actions", "audit_log", "legal_entities", "branches",
    "cost_centers", "role_scopes", "financial_evidence", "journal_evidence_links",
    "lease_measurements", "lease_amortization_lines", "advisory_proposals",
    "zatca_submission_intents", "guarantee_rule_sets", "guarantee_instruments",
    "guarantee_decisions", "accounting_command_receipts"
  ];
  for (const table of tables) {
    assert.match(sql, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`, "i"));
  }
  assert.match(
    sql,
    /ON organizations[^;]*id = app\.current_tenant_id\(\)/i
  );
  for (const table of ["users", "role_assignments", "role_scopes"]) {
    assert.match(
      sql,
      new RegExp(`ON ${table}[^;]*tenant_id = app\\.current_tenant_id\\(\\)`, "i")
    );
  }
  for (const table of [
    "accounting_periods", "accounts", "legal_entities", "guarantee_rule_sets"
  ]) {
    assert.match(sql, new RegExp(`ON ${table}[^;]*app\\.has_legal_entity_scope`, "i"));
  }
  for (const table of [
    "journal_entries", "journal_lines", "approval_actions", "audit_log", "branches",
    "cost_centers", "financial_evidence", "journal_evidence_links",
    "lease_measurements", "lease_amortization_lines", "advisory_proposals",
    "zatca_submission_intents", "guarantee_instruments", "guarantee_decisions",
    "accounting_command_receipts"
  ]) {
    assert.match(sql, new RegExp(`ON ${table}[^;]*app\\.has_branch_scope`, "i"));
  }
});
test("guarantee rules, instruments, and decisions fail closed", async () => {
  const { sql } = await allSql();
  assert.match(sql, /CREATE TABLE guarantee_rule_sets/i);
  assert.match(sql, /CREATE TABLE guarantee_instruments/i);
  assert.match(sql, /CREATE TABLE guarantee_decisions/i);
  assert.match(sql, /guarantee rule set requires independent scoped approval/i);
  assert.match(
    sql,
    /guarantee instrument verification requires an independent scoped approver/i
  );
  assert.match(sql, /guarantee decisions are append-only/i);
  assert.match(sql, /evaluation_sequence integer NOT NULL CHECK \(evaluation_sequence > 0\)/i);
  assert.match(sql, /approved guarantee requires verified matching base coverage/i);
  assert.match(sql, /approved tier four guarantee requires verified base and excess coverage/i);
  assert.match(sql, /issuer_approved boolean NOT NULL DEFAULT false/i);
  assert.match(
    sql,
    /instrument\.status = 'verified'[\s\S]*?instrument\.issuer_approved/i
  );
  assert.match(
    sql,
    /approved tier four guarantee requires independent tenant and finance control/i
  );
  assert.match(sql, /premium_estimate_minor bigint CHECK \(premium_estimate_minor >= 0\)/i);
});
test("delivery package tables fail closed and require independent human control", async () => {
  const { sql } = await allSql();
  assert.match(sql, /CREATE TABLE lease_measurements/i);
  assert.match(sql, /CREATE TABLE lease_amortization_lines/i);
  assert.match(sql, /CREATE TABLE advisory_proposals/i);
  assert.match(sql, /CREATE TABLE zatca_submission_intents/i);
  assert.match(sql, /lease measurement requires independent scoped approval/i);
  assert.match(sql, /lease amortization schedule does not reconcile/i);
  assert.match(sql, /advisory proposal must begin with an authenticated request/i);
  assert.match(sql, /advisory application requires a scoped finance manager/i);
  assert.match(sql, /approved_by_actor_id <> reviewed_by_actor_id/i);
  assert.match(sql, /applied_by_actor_id <> approved_by_actor_id/i);
  assert.match(sql, /production ZATCA activation requires a separate owner-approved migration/i);
  assert.match(sql, /status IN \('draft', 'prepared'\)/i);
  assert.doesNotMatch(
    sql,
    /zatca_submission_intents[^;]*status[^;]*\b(submitted|cleared|reported)\b/i
  );
});
test("ledger and audit immutability are enforced by triggers", async () => {
  const { sql } = await allSql();
  assert.match(sql, /posted journal entries are immutable/i);
  assert.match(sql, /posted journal lines are immutable/i);
  assert.match(sql, /audit_append_only/i);
  assert.match(sql, /journal entry is not balanced/i);
  assert.match(sql, /journal entry requires at least two lines/i);
  assert.match(sql, /accounting period is closed/i);
  assert.match(sql, /self approval is prohibited/i);
  assert.match(sql, /FOREIGN KEY \(tenant_id, period_id\)/i);
});
test("multi-company, branch, and evidence scopes are database-enforced", async () => {
  const { sql } = await allSql();
  assert.match(sql, /CREATE TABLE legal_entities/i);
  assert.match(sql, /CREATE TABLE branches/i);
  assert.match(sql, /CREATE TABLE cost_centers/i);
  assert.match(sql, /CREATE TABLE role_scopes/i);
  assert.match(sql, /current_legal_entity_id/i);
  assert.match(sql, /current_branch_id/i);
  assert.match(sql, /has_legal_entity_scope/i);
  assert.match(sql, /has_branch_scope/i);
  assert.match(sql, /actor_has_role_scope/i);
  assert.match(sql, /FOREIGN KEY \(tenant_id, legal_entity_id, period_id\)/i);
  assert.match(sql, /FOREIGN KEY \(tenant_id, legal_entity_id, account_id\)/i);
  assert.match(sql, /journal line scope must match its entry/i);
  assert.match(sql, /cost center scope must match the journal branch/i);
  assert.match(sql, /is_contra boolean NOT NULL/i);
  assert.match(sql, /source_type IN \('document', 'manual', 'adjustment'\)/i);
  assert.match(sql, /journal line uses an inactive or non-postable account/i);
  assert.match(sql, /document journal requires verified source evidence/i);
  assert.match(sql, /invalid journal lifecycle transition/i);
  assert.match(sql, /approved journal requires an independent approval action/i);
  assert.match(sql, /approval actor must match the authenticated database actor/i);
  assert.match(sql, /posting actor lacks the finance manager role and scope/i);
  assert.match(sql, /submitted journal requires an authenticated initiator action/i);
  assert.match(sql, /reversal must reference a posted journal entry/i);
  assert.match(sql, /reversal branch must match the original journal branch/i);
  assert.match(sql, /reversal lines must exactly invert the original journal entry/i);
  assert.match(sql, /mark_original_reversed/i);
  assert.match(sql, /journal date is outside its accounting period/i);
  assert.match(sql, /accounting_periods_no_overlap/i);
  assert.match(sql, /audit actor must match the authenticated database actor/i);
  assert.match(sql, /tenant_role_scopes_read_self/i);
  assert.match(sql, /DROP POLICY tenant_isolation_role_scopes/i);
  assert.match(sql, /journal entries cannot be deleted/i);
  assert.match(sql, /non-draft journal lines are immutable/i);
  assert.match(sql, /financial evidence cannot be deleted/i);
  assert.match(sql, /verified financial evidence is immutable/i);
  assert.match(sql, /submitted or posted journal evidence links are immutable/i);
  assert.match(sql, /journal evidence scope must match the journal branch/i);
  assert.match(sql, /source evidence reference must match the journal source reference/i);
  assert.match(sql, /approval_actions_append_only/i);
  assert.match(
    sql,
    /FOREIGN KEY \(tenant_id, legal_entity_id, reversal_of_id\)[^;]*REFERENCES journal_entries\(tenant_id, legal_entity_id, id\)/i
  );
  assert.match(sql, /status IN \('draft', 'submitted', 'approved', 'posted', 'rejected', 'reversed'\)/i);
  assert.match(sql, /journal_entries_one_posted_reversal/i);
  assert.match(sql, /UNIQUE \(tenant_id, legal_entity_id, sequence\)/i);
  assert.match(sql, /CREATE TABLE accounting_command_receipts/i);
  assert.match(sql, /PRIMARY KEY \(tenant_id, legal_entity_id, actor_id, idempotency_key\)/i);
  assert.match(sql, /accounting_command_receipts_append_only/i);
  assert.match(sql, /CREATE FUNCTION app\.authorize_journal_draft_insert/i);
  assert.match(sql, /CREATE TRIGGER authorize_journal_draft_insert/i);
  assert.match(sql, /NEW\.status <> 'draft'/i);
  assert.match(sql, /journal initiator must match the authenticated database actor/i);
  assert.match(
    sql,
    /ON accounting_command_receipts[\s\S]*?actor_id = app\.current_actor_id\(\)[\s\S]*?app\.has_branch_scope/i
  );
});
