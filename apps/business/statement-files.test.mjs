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
test('explicit directions cannot turn a debit into a receipt or override conflicting signs', () => {
  const date = '2026-12-21';
  for (const item of ['30,Debit', '+30,DR', '-30,credit', '30,سحب', '-30,دائن', '30,transfer', '30,']) {
    assert.throws(() => parseStatement('date,reference,amount,type\n' + date + ',01,' + item), /الصف 2، اتجاه/);
  }
  assert.throws(() => parseStatement('date,debit,credit,DR/CR\n' + date + ',30,,CR'), /يتعارض/);
  assert.throws(() => parseStatement('date,amount,direction,type\n' + date + ',30,credit,debit'), /يتعارض/);
  assert.throws(() => parseStatement('date,debit,credit,direction\n' + date + ',30,,other'), /غير واضح/);
  const signed = parseStatement('التاريخ,المبلغ,نوع العملية\n' + date + ',-30,مدين\n' + date + ',+20,إيداع');
  assert.deepEqual(signed.map(r => [r.debit, r.credit]), [['30', ''], ['', '20']]);
  const split = parseStatement('date,debit,credit,DR/CR,type\n' + date + ',30,,DR,transfer\n' + date + ',,20,CR,transfer');
  assert.deepEqual(split, signed);
});
test('currency fields require SAR on every row, including Arabic and abbreviated headings', () => {
  for (const name of ['CCY', 'currency_code', 'Transaction Currency', 'عملة العملية', 'رمز العملة']) {
    const first = 'date,amount,' + name + '\n2026-12-21,30,SAR\n2026-12-22,60,';
    assert.throws(() => parseStatement(first + 'USD'), /الصف 3.*السعودي/);
    assert.throws(() => parseStatement(first), /الصف 3.*السعودي/);
    assert.equal(parseStatement(first + 'ر.س')[1].credit, '60');
  }
});
test('rejects mixed or missing own account identifiers without leaking them into results', () => {
  for (const name of ['account', 'Account No.', 'رقم الحساب', 'IBAN', 'رقم الآيبان']) {
    const first = 'date,amount,' + name + '\n2026-12-21,30,001\n2026-12-22,60,';
    assert.throws(() => parseStatement(first + '01'), /الصف 3.*حساب واحد/);
    assert.throws(() => parseStatement(first), /الصف 3.*حساب واحد/);
    assert.deepEqual(parseStatement(first + '٠٠١')[1], {
      date: '2026-12-22', reference: '', description: '', debit: '', credit: '60', balance: ''
    });
  }
  const dual = 'date,amount,account,iban,beneficiary account\n2026-12-21,30,001,SA00 123,A\n2026-12-22,60,001,';
  assert.equal(parseStatement(dual + 'sa00123,B').length, 2);
  assert.throws(() => parseStatement(dual + 'SA00 456,B'), /الصف 3.*حساب واحد/);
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
