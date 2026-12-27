import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as compiler from 'node:module';
import { runInNewContext } from 'node:vm';

const source = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const baseline = source('server/routers/accountingBaseline.ts');
const accounting = source('server/routers/accounting.ts');
const ui = source('client/src/pages/sectors/AccountingSector.tsx');
const exporter = source('client/src/pages/sectors/AccountingExport.tsx');
const strip = compiler.stripTypeScriptTypes ?? (await import('typescript')).transpile;
function section(text, start, end) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'missing section ' + start);
  return text.slice(a, b);
}

// Run actual query callbacks against an in-memory SQL recorder. These tests
// cover arguments and response boundaries. They do not replace PostgreSQL tests.
function query(text, name, next, records = []) {
  const part = section(text, name + ': accountingProcedure', next + ': accountingProcedure');
  const callback = part.slice(part.indexOf('.query(') + 7, part.lastIndexOf('}),') + 1);
  const calls = [];
  const run = runInNewContext(strip('(' + callback + ')'), {
    resolveTenantId: user => user.tenant,
    assertRange: runInNewContext(strip('(' + section(baseline, 'function assertRange', 'export const accountingBaselineRouter') + ')'), { TRPCError: Error }),
    TRPCError: class extends Error { constructor({ message }) { super(message); } },
    sql: (strings, ...args) => ({ text: strings.join('?'), args }),
    rows: async statement => { calls.push(statement); return records; },
  });
  return { calls, run: input => run({ ctx: { user: { tenant: 'test-office' } }, input }) };
}

const year = { from: '2024-01-01', to: '2024-12-31' };
test('Financial reads use admitted accounting scope, strict fields and real calendar days', () => {
  for (const text of [baseline, accounting]) {
    assert.match(text, /admittedEnterpriseProcedure\(["']accounting["'], ["']accounting["']\)/);
    assert.match(text, /from: accountingDate, to: accountingDate,?\s*\}\)\.strict\(\)/);
  }
  const valid = runInNewContext(strip('(' + section(baseline, 'function isValidDate', 'const accountingDate') + ')'));
  assert.ok(valid('2024-02-29'));
  for (const d of ['2026-02-29', '2026-04-31', '2026-1-01', '']) assert.equal(valid(d), false);
});

test('Bank candidates require same-tenant dated SAR payments and flag overflow', async () => {
  const row = { amount: '12.50', date: '2024-10-01', reference: 'R', invoiceNumber: '1', status: 'PAID' };
  const { calls, run } = query(baseline, 'bankCandidates', 'customerSubledger', Array(5001).fill(row));
  await assert.rejects(run({ from: year.to, to: year.from }));
  await assert.rejects(run({ ...year, to: '2025-01-01' }));
  assert.equal(calls.length, 0);
  const result = await run(year);
  assert.equal(result.truncated, true);
  assert.equal(result.rows.length, 5000);
  assert.equal(result.rows[0].amount, '12.50');
  const [{ text, args }] = calls;
  assert.deepEqual(args, ['test-office', year.from, year.to, 5001]);
  assert.match(text, /i\.id = p\.invoice_id AND i\.tenant_id = p\.tenant_id/);
  assert.match(text, /p\.tenant_id = \? AND p\.payment_status = 'PAID'/);
  assert.match(text, /p\.currency = 'SAR' AND p\.amount > 0/);
  assert.match(text, /p\.paid_at >= .*Asia\/Riyadh/);
  assert.match(text, /p\.paid_at < .*\?::date \+ 1.*Asia\/Riyadh/);
  assert.doesNotMatch(text, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE)\b|p\.created_at/);
  const exact = query(baseline, 'bankCandidates', 'customerSubledger', Array(5000).fill(row));
  assert.equal((await exact.run(year)).truncated, false);
});

test('Opening row carries prior balance once even during an empty period', async () => {
  const { calls, run } = query(baseline, 'customerSubledger', 'trialBalance', [{ id: 4 }]);
  await run({ customerId: 4, dateFrom: year.from, dateTo: year.to });
  const statement = calls[1];
  const opening = statement.args.find(arg => arg?.text?.includes("'opening'"));
  assert.match(opening.text, /0::numeric AS debit, 0::numeric AS credit/);
  assert.match(opening.text, /COALESCE\(SUM\(debit-credit\), 0\) AS movement/);
  assert.match(opening.text, /WHERE event_date < \?::date/);
  assert.deepEqual(opening.args, [year.from, year.from]);
  assert.match(statement.text, /SUM\(movement\) OVER \(ORDER BY event_date,sort_key,kind,source_id/);
  assert.ok(statement.args.some(arg => arg?.text?.includes('event_date>=?::date')));
  await run({ customerId: 4 });
  assert.equal(calls[3].args.some(arg => arg?.text?.includes("'opening'")), false);
});

test('Export rejects oversized periods without truncating. All posted lines are scoped.', async () => {
  const { run, calls } = query(accounting, 'ledgerForExport', 'getLedger', Array(10000).fill({}));
  await assert.rejects(run({ ...year, to: '2025-01-01' }));
  const result = await run(year);
  assert.equal(result.lines.length, 10000);
  assert.deepEqual(calls[0].args, ['test-office', year.from, year.to, 10001]);
  assert.match(calls[0].text, /a\.tenant_id = je\.tenant_id/);
  assert.match(calls[0].text, /je\.tenant_id = \? AND je\.status = 'posted'/);
  assert.match(calls[0].text, /je\.date >= \? AND je\.date <= \?/);
  const oversized = query(accounting, 'ledgerForExport', 'getLedger', Array(10001).fill({}));
  await assert.rejects(oversized.run(year), /10,000/);
});

test('Arabic print and CSV use the complete report and handle untrusted cells as text', () => {
  const cell = runInNewContext(strip('(' + section(exporter, 'function csvCell', 'function exportToSpreadsheetCsv') + ')'));
  for (const v of ['=SUM(A1)', ' +cmd', '-1', '\t@A']) assert.ok(cell(v).startsWith('"\''));
  assert.equal(cell('قيد "أ"'), '"قيد ""أ"""');
  const table = runInNewContext(strip('(' + section(exporter, 'function ledgerTable', 'function printLedger') + ')'));
  const lines = Array.from({ length: 302 }, (_, i) => ({ entry_number: String(i), credit: '0.00', debit: '8.20' }));
  const output = table({ lines });
  assert.equal(output.length, 303);
  assert.equal(output.at(-1)[0], '301');
  assert.match(exporter, /documentElement.dir = 'rtl'/);
  assert.match(exporter, /row\.insertCell\(\)\.textContent = value/);
  assert.doesNotMatch(exporter, /\.innerHTML|document\.write|\.slice\(0, 30\)/);
  assert.match(exporter, /ledgerForExport\.query\(\{ from, to \}\)/);
  assert.ok(ui.includes("navigate('/accounting/banks')"));
  assert.ok(ui.includes('المحقق المالي'));
});

const invoices = source('client/src/pages/accounting/Invoices.tsx');
const routes = section(source('server/routers.ts'), '  invoices: router({', '  trips: tripsRouter,');
test('Invoice payments, detail and order lines are scoped, without finance writes', () => {
  assert.equal(routes.match(/admittedEnterpriseProcedure\("accounting", "accounting"\)/g)?.length, 2);
  assert.doesNotMatch(routes, /\.mutation\(|\b(?:INSERT|DELETE|UPDATE|TRUNCATE)\b/);
  assert.equal(routes.match(/p\.tenant_id = i\.tenant_id AND p\.invoice_id = i\.id/g)?.length, 2);
  assert.equal(routes.match(/p\.payment_status = 'PAID' AND p\.currency = 'SAR'/g)?.length, 2);
  assert.match(routes, /WHEN received > 0 THEN 'partial'/);
  assert.match(routes, /WHEN received > gross THEN 'excess'/);
  assert.match(routes, /s\.tenant_id = r\.tenant_id AND s\.id = r\.sales_order_id/);
  assert.match(routes, /l\.sales_order_id = s\.id AND l\.tenant_id = s\.tenant_id/);
  assert.equal(baseline.match(/i\.status NOT IN \('draft','cancelled'\)/g)?.length, 2);
  assert.match(baseline, /linked\.status NOT IN \('draft','cancelled'\)/);
  assert.ok(invoices.includes('بنود أوامر البيع المرتبطة بالدفعات'));
  assert.ok(invoices.includes('downloadRows'));
  assert.ok(invoices.includes('printRows'));
});

test('Editable draft uses exact halalas with Arabic input, no persistence or payment', () => {
  const functions = section(invoices, 'function digits', 'function Draft');
  const { amount, money } = runInNewContext(strip(functions + '\n({ amount, money })'));
  const line = { label: 'خدمة', quantity: '٣', price: '٠٫١٠', discount: '0.01', tax: '0.04' };
  assert.equal(amount(line), 33n);
  assert.equal(money(amount(line)), '0.33');
  assert.equal(amount({ ...line, discount: '0.31' }), null);
  assert.equal(amount({ ...line, quantity: '-1' }), null);
  assert.equal(amount({ ...line, price: '0.005' }), null);
  assert.equal(amount({ ...line, label: ' ' }), null);
  assert.doesNotMatch(invoices, /localStorage|sessionStorage|\.useMutation\(|\.mutate\(|fetch\(["']/);
});

test('only positive finite SAR payments count in aging and carry-forward', () => {
  for (const [name, next] of [['receivablesAging','bankCandidates'], ['customerSubledger', 'trialBalance']]) {
    const statement = section(baseline, name + ': accountingProcedure', next + ': accountingProcedure');
    assert.match(statement, /p\.currency='SAR'\s+AND p\.amount > 0 AND p\.amount <> 'NaN'::numeric/);
  }
});
