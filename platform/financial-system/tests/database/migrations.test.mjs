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
  assert.equal(names.length, 5);
  assert.deepEqual(names, [...names].sort());
  assert.doesNotMatch(sql, /\bINSERT\s+INTO\b/i);
});
test("every tenant table has RLS and a tenant policy", async () => {
  const { sql } = await allSql();
  for (const table of ["accounting_periods","accounts","journal_entries","journal_lines","users","role_assignments","approval_actions","audit_log"]) {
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
