import test from 'node:test';
import assert from 'node:assert/strict';
import { makeXlsx, parseStatement, readStatement } from '../../client/src/finance/statementFiles.mjs';

test('Arabic date, grouped amounts, embedded comma, multiline quoted text and escaped quotes', () => {
  assert.deepEqual(parseStatement('\ufeffالتاريخ,المرجع,البيان,مدين,دائن,الرصيد\r\n٢٣/١٢/٢٠٢٦,001,"a, ""b""\nc",٠,١٬٢٣٤٫٥٠,"(1,000.50)"'), [
    { date: '2026-12-23', reference: '001', description: 'a, "b"\nc', debit: '0', credit: '1234.50', balance: '-1000.50' }
  ]);
});
test('TSV and signed movements, duplicates remain visible', async () => {
  const text = 'date\tamount\tcurrency\n2026-11-01\t-23.10\tSAR\n2026-11-01\t-23.10\tSAR\n';
  const rows = await readStatement(new File([text], 'a.tsv'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].debit, '23.10');
  assert.equal(rows[1].credit, '');
  assert.equal(parseStatement('date;amount\n1/12/2026;4')[0].credit, '4');
});
test('reject malformed amounts or dates and report exact row', () => {
  for (const row of ['2026-02-29,4,', '2026-03-02,1,2', '2026-03-02,-2,', '2026-03-02,0,', '2026-03-02,0.001,', '2026-03-02,"123,45",', '2026-03-02,"4']) {
    assert.throws(() => parseStatement('Date,Debit,Credit\n2026-01-01,,1\n' + row), /الصف 3/);
  }
});
test('fail closed for ambiguous columns, non-SAR, invalid XLSX or oversized files', async () => {
  assert.throws(() => parseStatement('date,amount,debit\n2026-01-01,4,'), /الموقّع/);
  assert.throws(() => parseStatement('amount,date,التاريخ\n4,2026-01-01,'), /مكرر/);
  assert.throws(() => parseStatement('date,amount,currency\n2026-01-01,4,USD'), /السعودي/);
  assert.throws(() => parseStatement('date,other\n2026-01-01,12'), /مدين/);
  await assert.rejects(readStatement(new File(['bad'], 'bad.xlsx')), /تالف/);
  await assert.rejects(readStatement({ size: 6 * 1024 * 1024 }), /ميغابايت/);
  await assert.rejects(readStatement(new File(['x'], 'bad.xlsm')), /XLSX/);
});
test('export builds literal strings and numeric cells, never a formula', async () => {
  const blob = makeXlsx([['المرجع', 'دائن'], ['=X<&>', 1.25]]);
  const bytes = await blob.text();
  assert.equal(bytes.slice(0, 2), 'PK');
  assert.match(bytes, /inlineStr.*=X&lt;&amp;&gt;/);
  assert.match(bytes, /<v>1.25<\/v>/);
  assert.doesNotMatch(bytes, /<f[ >]/);
});
