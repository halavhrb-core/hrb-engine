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
  assert.equal(names.length, 6);
  assert.deepEqual(names, [...names].sort());
  assert.doesNotMatch(sql, /\bINSERT\s+INTO\b/i);
});
test("every tenant table has RLS and a tenant policy", async () => {
  const { sql } = await allSql();
  for (const table of [
    "accounting_periods", "accounts", "journal_entries", "journal_lines", "users",
    "role_assignments", "approval_actions", "audit_log", "legal_entities", "branches",
    "cost_centers", "role_scopes", "financial_evidence", "journal_evidence_links"
  ]) {
    assert.match(sql, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`, "i"));
    assert.match(sql, new RegExp(`ON ${table}[^;]*tenant_id = app\\.current_tenant_id\\(\\)`, "i"));
  }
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
  assert.match(sql, /reversal must reference a posted journal entry/i);
  assert.match(sql, /journal entries cannot be deleted/i);
  assert.match(sql, /non-draft journal lines are immutable/i);
  assert.match(sql, /financial evidence cannot be deleted/i);
  assert.match(sql, /verified financial evidence is immutable/i);
  assert.match(sql, /submitted or posted journal evidence links are immutable/i);
  assert.match(sql, /approval_actions_append_only/i);
  assert.match(
    sql,
    /FOREIGN KEY \(tenant_id, legal_entity_id, reversal_of_id\)[^;]*REFERENCES journal_entries\(tenant_id, legal_entity_id, id\)/i
  );
  assert.match(sql, /status IN \('draft', 'submitted', 'approved', 'posted', 'rejected', 'reversed'\)/i);
  assert.match(sql, /journal_entries_one_posted_reversal/i);
  assert.match(sql, /UNIQUE \(tenant_id, legal_entity_id, sequence\)/i);
});
