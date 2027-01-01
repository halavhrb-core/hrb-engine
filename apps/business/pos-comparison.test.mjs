import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePos } from '../../client/src/finance/posComparison.mjs';

const shift = {
  date: '2026-12-01', branch: 'فرع اختبار', shift: 'صباح', reference: 'S-1',
  gross: '25000', discount: '0', returns: '0', cash: '5500', deposited: '18000', deferred: '0', fees: '0',
};

test('retains the full signed cash difference and optional evidence', () => {
  assert.equal(comparePos(shift).difference, 150000);
  const extra = comparePos({ ...shift, cash: '7000.01', stock: 'INV-1', camera: 'C-2' });
  assert.equal(extra.difference, -1);
  assert.ok(extra.rows.some(row => row[1] === 'INV-1'));
  assert.ok(extra.rows.some(row => row[1] === 'C-2'));
});

test('net deposits, fees, discounts, returns, deferred sales and Arabic decimals reconcile to the halala', () => {
  const result = comparePos({ ...shift, gross: '١٠٠٫٣', discount: '1.10', returns: '2.2',
    cash: '10', deposited: '80.90', deferred: '5', fees: '1.10' });
  assert.equal(result.net, 9700);
  assert.equal(result.accounted, 9700);
  assert.equal(result.difference, 0);
});

test('blank or ambiguous data is never treated as zero', () => {
  for (const key of Object.keys(shift)) assert.throws(() => comparePos({ ...shift, [key]: '  ' }));
  for (const gross of ['-1', '1.234', 'NaN', '1,000', '1e3', '1000000000000']) assert.throws(() => comparePos({ ...shift, gross }));
  assert.throws(() => comparePos({ ...shift, date: '2026-02-29' }));
  assert.throws(() => comparePos({ ...shift, discount: '25001' }));
});
