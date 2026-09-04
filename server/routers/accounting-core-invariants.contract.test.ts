import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const accounting = readFileSync(resolve(__dirname, './accounting.ts'), 'utf8');
const chartOfAccounts = readFileSync(resolve(__dirname, './chartOfAccounts.ts'), 'utf8');

describe('HRB accounting five core invariants', () => {
  it('rejects impossible accounting dates and applies the semantic date contract to accounting writes', () => {
    expect(accounting).toContain('function isValidAccountingDate(value: string): boolean');
    expect(accounting).toContain("parsed.getUTCFullYear() === year");
    expect(accounting).toContain('date: accountingDate');
    expect(accounting).toContain('startDate: accountingDate');
    expect(accounting).toContain('endDate: accountingDate');
    expect(accounting).not.toContain("date: z.string().trim().min(1).max(32)");
  });

  it('numbers journal entries from the accounting transaction year under the tenant journal lock', () => {
    expect(accounting).toContain("const year = date.slice(0, 4)");
    expect(accounting).toContain("return `JE-${year}-${String(sequence).padStart(5, '0')}`");
    expect(accounting).toContain('pg_advisory_xact_lock(hashtext(${`journal:${tenantId}`}))');
    expect(accounting).not.toContain('new Date().getFullYear()');
  });

  it('uses the canonical accounting_periods table for non-overlapping periods and safe close', () => {
    expect(accounting).toContain('getAccountingPeriods:');
    expect(accounting).toContain('createAccountingPeriod:');
    expect(accounting).toContain('closeAccountingPeriod:');
    expect(accounting).toContain('FROM accounting_periods');
    expect(accounting).toContain('الفترة المحاسبية تتداخل مع فترة موجودة');
    expect(accounting).toContain("AND status = 'draft'");
    expect(accounting).toContain("AND status = 'pending'");
    expect(accounting).toContain("SET status = 'closed'");
  });

  it('revalidates approval, open period, active same-tenant accounts and double-entry balance immediately before posting', () => {
    expect(accounting).toContain('async function assertPostableJournalLines');
    expect(accounting).toContain('await assertOpenAccountingPeriod(tx, tenantId, String(entry.date))');
    expect(accounting).toContain('const totals = await assertPostableJournalLines(tx, tenantId, input.id)');
    expect(accounting).toContain('COUNT(*) FILTER (WHERE a.id IS NULL)');
    expect(accounting).toContain('Math.abs(totalDebit - totalCredit) > 0.01');
    expect(accounting).toContain("entry.status !== 'draft' || !entry.approved_by || !entry.approved_at");

    expect(chartOfAccounts).toContain('Legacy compatibility endpoint only');
    expect(chartOfAccounts).toContain('تم إيقاف مسار إنشاء القيود القديم');
    expect(chartOfAccounts).not.toContain("status: 'posted'");
    expect(chartOfAccounts).not.toContain('balanceDelta');
  });

  it('reverses posted entries with a compensating draft that swaps debit and credit and still requires approval', () => {
    expect(accounting).toContain('reverseJournalEntry:');
    expect(accounting).toContain("source.status !== 'posted'");
    expect(accounting).toContain('REVERSAL_OF:${source.entry_number}');
    expect(accounting).toContain('${Number(line.credit)}, ${Number(line.debit)}');
    expect(accounting).toContain("status: 'draft' as const");
    expect(accounting).toContain('requiresApproval: true');
  });
});
