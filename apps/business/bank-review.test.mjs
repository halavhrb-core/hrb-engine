import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewBank } from '../../client/src/finance/bankReview.mjs';

const date = '2026-12-10';
const incoming = (reference, credit = '100.00', extra = {}) =>
  ({ date, reference, description: 'سداد', debit: '', credit, balance: '', ...extra });
const receipt = (reference, extra = {}) =>
  ({ date, reference, invoiceNumber: 'INV-1', amount: '100.00', ...extra });
const debit = (reference, amount, extra = {}) =>
  incoming(reference, '', { debit: amount, ...extra });

test('matches a unique paid credit only by the full triple and retains reference precision', () => {
  const rows = Object.freeze([Object.freeze(incoming(' 0001 ')), debit('02', '100'), incoming('003', '0.10')]);
  const r = reviewBank(rows, [receipt('0001'), receipt('02'), receipt('003', { amount: '0.1' })]);
  assert.deepEqual(r.counts, { matched: 2, unmatched: 1, suggested: 0, conflict: 0 });
  assert.deepEqual(r.items.map(i => i.invoiceNumber), ['INV-1', '', 'INV-1']);
  assert.deepEqual(r.items.map(i => i.index), [0, 1, 2]);
  assert.equal(r.totalCreditHalalas, 10010);
  assert.equal(r.totalDebitHalalas, 10000);
  assert.equal(r.openingHalalas, null);
  assert.equal(r.closingHalalas, null);
  assert.equal(rows[0].reference, ' 0001 ');
  assert.equal(reviewBank([incoming('01')], [receipt('1')]).items[0].match, 'suggested');
});

test('repeated references on either side cannot be used or suggested twice', () => {
  const pair = reviewBank([incoming('A'), incoming('A')], [receipt('A')]);
  assert.equal(pair.items.length, 2);
  assert.equal(pair.totalCreditHalalas, 20000);
  assert.equal(pair.counts.conflict, 2);
  assert.ok(pair.items.every(r => r.risk === 'high' && r.reasons.length && !r.invoiceNumber));
  const double = reviewBank([incoming('A'), incoming('B')], [receipt('A'), receipt('A')]);
  assert.deepEqual(double.items.map(r => r.match), ['conflict', 'unmatched']);
  assert.equal(reviewBank([debit('A', '3'), incoming('A')], [receipt('A')]).counts.conflict, 2);
});

test('date or amount mismatch blocks matching and reserves the candidate', () => {
  const r = reviewBank([incoming('A', '125'), incoming('B'), incoming('C')], [
    receipt('A'), receipt('C', { date: '2026-12-11' }),
  ]);
  assert.deepEqual(r.items.map(item => item.match), ['conflict', 'unmatched', 'conflict']);
  assert.ok(r.items.every(item => item.invoiceNumber === ''));
});

test('an unambiguous suggestion is never a confirmed match, even if processed before the exact reference', () => {
  const rows = [incoming(''), incoming('A')];
  const r = reviewBank(rows, [receipt('A'), receipt('B', { invoiceNumber: 'INV-2' })]);
  assert.deepEqual(r.items.map(i => [i.match, i.invoiceNumber]), [['suggested', 'INV-2'], ['matched', 'INV-1']]);
  assert.equal(reviewBank(rows, [receipt('A')]).items[0].match, 'unmatched');
  assert.equal(reviewBank([incoming('')], [receipt('')]).items[0].match, 'suggested');
  assert.equal(reviewBank([incoming('Z')], [receipt('A'), receipt('B')]).counts.suggested, 0);
  assert.equal(reviewBank([incoming('Y'), incoming('Z')], [receipt('A')]).counts.suggested, 0);
  assert.equal(reviewBank([incoming(''), incoming('')], [receipt('A')]).counts.conflict, 2);
});

test('balances preserve exact halalas, zero and negative numbers, and re-anchor after one difference', () => {
  const rows = [incoming('A', '0.10'), incoming('B', '0.20', { balance: '0.30' }),
    debit('C', '0.31', { balance: '-0.01' }), incoming('D', '100', { balance: '100' }),
    debit('E', '100.00', { balance: '0.00' })];
  const r = reviewBank(rows, [receipt('D')], { openingBalance: '0' });
  assert.equal(r.balanceErrors, 1);
  assert.equal(r.items[3].expectedBalanceHalalas, 9999);
  assert.equal(r.items[3].risk, 'critical');
  assert.equal(r.items[3].match, 'conflict');
  assert.equal(r.openingHalalas, 0);
  assert.equal(r.inferredOpening, false);
  assert.equal(r.closingHalalas, 0);
  assert.equal(r.expectedClosingHalalas, -1);
});

test('descending statements preserve output order and infer opening through missing balances', () => {
  const r = reviewBank([debit('C', '1.05', { date: '2026-12-12' }),
    incoming('B', '1', { date: '2026-12-11', balance: '3.40' }), incoming('A', '2')]);
  assert.deepEqual(r.items.map(i => i.reference), ['C', 'B', 'A']);
  assert.equal(r.inferredOpening, true);
  assert.equal(r.openingHalalas, 40);
  assert.equal(r.closingHalalas, 235);
  assert.equal(r.balanceErrors, 0);
});

test('patterns identify large, repeated and possibly split amounts without mixing dates or directions', () => {
  const rows = [debit('A', '120'), debit('B', '100'), debit('C', '80'),
    incoming('D', '99'), incoming('E', '99'), incoming('F', '99'), incoming('G', '300'),
    debit('H', '20', { date: '2026-12-11' })];
  const r = reviewBank(rows, [], { largeAmount: 300 });
  assert.deepEqual(r.items.map(i => i.risk), ['high', 'high', 'high', 'medium', 'medium', 'medium', 'high', 'low']);
  assert.match(r.items[0].reasons.join(' '), /تجزئة/);
  assert.match(r.items[3].reasons.join(' '), /تكرر المبلغ/);
  assert.match(r.items[6].reasons.join(' '), /المبلغ الكبير/);
});

test('invalid amounts, dates, non-SAR, incomplete receipts and unsafe totals fail closed', () => {
  for (const value of ['-100', '01.001', '0', '1e3', '1,200', '1.2.3', '90071992547409.92', '', NaN, Infinity]) {
    assert.throws(() => reviewBank([incoming('R', value)]));
  }
  for (const extra of [{ debit: '10' }, { date: '2026-02-29' }, { date: '10/12/2026' },
    { reference: 'A\u202eB' }, { currency: 'USD' }, { balance: '10.222' }]) {
    assert.throws(() => reviewBank([incoming('A', '100', extra)]));
  }
  for (const extra of [{ status: 'FAILED' }, { currency: 'EUR' }, { invoiceNumber: '' }, { amount: '0' }]) {
    assert.throws(() => reviewBank([incoming('A')], [receipt('A', extra)]));
  }
  assert.throws(() => reviewBank([incoming('A', '90071992547409.91'), incoming('B')]));
  assert.throws(() => reviewBank([incoming('A')], [], { largeAmount: 0 }));
  assert.throws(() => reviewBank([incoming('A'), incoming('B', '80', { date: '2026-12-11' }), incoming('C')]));
  assert.throws(() => reviewBank([]));
  assert.throws(() => reviewBank(new Array(50001)));
});

test('10,000 rows retain source indices and every eligible invoice', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => incoming(String(i)));
  const receipts = rows.map(row => receipt(row.reference, { invoiceNumber: 'INV-' + row.reference }));
  const r = reviewBank(rows, receipts);
  assert.equal(r.counts.matched, 10000);
  assert.equal(r.items[9999].invoiceNumber, 'INV-9999');
  assert.equal(r.totalCreditHalalas, 100000000);
});

test('single-day reverse chronology is opt-in and preserves statement indices and genuine discrepancies', () => {
  const rows = [debit('LAST', '25', { balance: '75' }), incoming('FIRST', '100', { balance: '100' })];
  const forward = reviewBank(rows);
  assert.ok(forward.singleDay && forward.balanceErrors === 1);
  const reversed = reviewBank(rows, [], { singleDayOrder: 'newest' });
  assert.deepEqual(reversed.items.map(i => i.index), [0, 1]);
  assert.equal(reversed.balanceErrors, 0);
  assert.equal(reversed.openingHalalas, 0);
  assert.equal(reversed.closingHalalas, 7500);
  assert.equal(reviewBank(rows, [], {singleDayOrder:'newest', openingBalance:'1'}).balanceErrors, 1);
  assert.throws(() => reviewBank(rows, [], {singleDayOrder: 'unknown'}));
  const mixed = reviewBank([{...rows[1],date:'2026-12-09'},rows[0]],[],{singleDayOrder:'newest'});
  assert.equal(mixed.singleDay, false);
  assert.equal(mixed.newestFirst, false);
  assert.equal(mixed.balanceErrors, 0);
});
