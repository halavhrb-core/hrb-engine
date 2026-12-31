import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = readFileSync(new URL('../../client/src/pages/ReportsCenter.tsx', import.meta.url), 'utf8');
const formatters = source.slice(source.indexOf('type Rows ='), source.indexOf('export default function'));
const moduleCode = stripTypeScriptTypes(formatters) + '\nexport { incomeRows, snapshotRows };';
const { incomeRows, snapshotRows } = await import('data:text/javascript;base64,' + Buffer.from(moduleCode).toString('base64'));

test('posted income rows carry the period, all lines and results in both outputs', () => {
  const data = { dateFrom: '2026-11-01', dateTo: '2026-11-30', revenue: 0.1, expenses: 0.3,
    netProfit: 0.1 - 0.3, lines: [
      { code: '010', name: 'مبيعات', type: 'revenue', amount: '0.10' },
      { code: '020', name: 'نقل', type: 'expense', amount: '0.30' },
    ] };
  assert.deepEqual(incomeRows({ ...data, lines: [] }), []);
  const rows = incomeRows(data);
  assert.equal(rows.length, 6);
  assert.equal(rows.at(-1).at(-1), '-0.20');
  assert.equal(rows[1][3], '010');
  assert.ok(rows.slice(1).every(row => row[0] === data.dateFrom && row[1] === data.dateTo));
});

test('snapshots retain true zeroes, suppress unavailable values, and show read time', () => {
  const rows = snapshotRows({ a: 0, b: null, c: '1.05', d: undefined }, 1700000000000);
  assert.deepEqual(rows.slice(1).map(row => row[1]), [0, '1.05']);
  assert.ok(rows[1][2].length > 0);
  assert.deepEqual(snapshotRows({ a: null }, 0), []);
});

test('only selected permitted sources run and stale or failed rows cannot export', () => {
  for (const token of ['enabledModules.includes(report.requiredModule)', 'accountingBaseline.incomeStatement.useQuery({ dateFrom, dateTo }',
    'type === "financial" && valid', 'financial.data?.dateFrom === dateFrom', 'financial.data.dateTo === dateTo',
    '!query.isFetching && !query.isError && !query.isPlaceholderData', 'printRows(title, rows)',
    'downloadRows(title, rows)', 'if (!rows.length || !type) return;']) assert.ok(source.includes(token), token);
});
