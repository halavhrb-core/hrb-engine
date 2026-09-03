import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const accounting = readFileSync(resolve(__dirname, "./accounting.ts"), "utf8");
const schema = readFileSync(resolve(__dirname, "../../drizzle/schema.ts"), "utf8");

describe("HRB accounting posted-ledger authority", () => {
  it("derives monthly revenue and expenses from posted account-nature journal lines", () => {
    expect(accounting).toContain("WHEN a.type = 'revenue' THEN jl.credit - jl.debit");
    expect(accounting).toContain("WHEN a.type = 'expense' THEN jl.debit - jl.credit");
    expect(accounting).toContain("je.status = 'posted'");
    expect(accounting).not.toContain("SUM(total_debit) AS total");
  });

  it("derives financial balances from the posted ledger rather than accounts.balance", () => {
    expect(accounting).toContain("WHEN a.type IN ('asset', 'expense') THEN jl.debit - jl.credit");
    expect(accounting).toContain("ELSE jl.credit - jl.debit");
    expect(accounting).toContain("JOIN journal_entries je");
    expect(accounting).toContain("JOIN accounts a");
    expect(accounting).not.toContain("SUM(balance) AS total");
  });

  it("matches the canonical schema where tenant ownership is on headers and accounts, not journal_lines", () => {
    const journalLinesBlock = schema.slice(
      schema.indexOf("export const journalLines"),
      schema.indexOf("// ── Accounting: Expense Categories"),
    );
    expect(journalLinesBlock).not.toContain("tenantId:");
    expect(accounting).not.toContain("jl.tenant_id");
    expect(accounting).not.toContain("(tenant_id, entry_id, account_id");
    expect(accounting).toContain("a.tenant_id = je.tenant_id");
    expect(accounting).toContain("je.tenant_id = ${tenantId}");
  });

  it("validates each journal account against the authenticated tenant before writing a line", () => {
    expect(accounting).toContain("WHERE id = ${line.accountId}");
    expect(accounting).toContain("AND tenant_id = ${tenantId}");
    expect(accounting).toContain("أحد حسابات القيد غير موجود أو لا يتبع المؤسسة الحالية");
  });

  it("requires explicit per-user external-processing consent at both accounting AI entry points", () => {
    const calls = accounting.match(
      /assertUserConsent\(tenantId, ctx\.user\.id, 'ai_external_processing'\)/g,
    ) ?? [];
    expect(calls).toHaveLength(2);
    expect(accounting).toContain("analyzeTextForEntries");
    expect(accounting).toContain("analyzeFileForEntries");
  });
});
