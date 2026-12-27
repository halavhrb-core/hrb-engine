import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gridText} from '../../client/src/finance/pdfStatement.mjs';
import {parseStatement} from '../../client/src/finance/statementFiles.mjs';
import {reviewBank} from '../../client/src/finance/bankReview.mjs';
const text=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const cells=(v,y)=>v.map((str,i)=>({str,transform:[1,0,0,1,100*i,y],width:30}));
const header=cells(['التاريخ','المرجع','البيان','مدين','دائن','الرصيد'],400);
const entry=cells(['2026-12-01','A178','دفعة','','300.01','400.01'],370);
test('PDF text grid preserves amount, reference and balance for a single exact match',()=>{
  const parsed=parseStatement('date\treference\tdescription\tdebit\tcredit\tbalance\n'+gridText([...header,...entry]).join('\n'));
  const review=reviewBank(parsed,[{date:'2026-12-01',reference:'A178',amount:'300.01',invoiceNumber:'TEST-1'}]);
  assert.equal(review.items[0].invoiceNumber,'TEST-1');
  assert.equal(review.closingHalalas,40001);
  assert.equal(review.openingHalalas,10000);
});
test('PDF silently dropping unknown grid layouts or values is forbidden',()=>{
  for(const invalid of [[],entry,[...header,...entry.slice(0,-1)],[...header,...entry,...cells(['unclear'],355)]])
    assert.throws(()=>gridText(invalid));
});
test('Bank preview sends date bounds only and refuses partial matching',()=>{
  const page=text('client/src/pages/accounting/BankAccounts.tsx');
  const desk=text('client/src/finance/reviewDesk.mjs');
  assert.match(page,/bankCandidates\.query\(range\)/);
  assert.match(desk,/lookup\(range\(\)\)/);
  assert.match(desk,/if\(data.truncated\) throw/);
  assert.doesNotMatch(desk,/\.mutate\(|localStorage|sessionStorage|fetch\(/);
  assert.match(text('client/src/navigation/enterpriseNavigation.ts'),/bank-review.*accounting\/banks.*requiredPermissions: \["accounting"\]/);
});
test('Downloads use scoped portal responses and correctly dated customer subledger',()=>{
  const customer=text('client/src/pages/mobile/ClientView.tsx'),credit=text('client/src/pages/accounting/Receivables.tsx');
  assert.match(customer,/externalCustomerPortal\.listInvoices/);
  assert.doesNotMatch(customer,/accountingBaseline|trpc\.invoices/);
  assert.match(credit,/customerSubledger\.useQuery/);
  assert.match(credit,/dateFrom:start, dateTo:end/);
  assert.match(credit,/رصيد افتتاحي/);
  assert.match(text('server/routers/externalCustomerPortal.ts'),/eq\(externalCustomerAccess.updatedAt, input.expectedUpdatedAt\)/);
});

test('large balances preserve each halala on screen and in text cells beyond Excel precision', async () => {
  const {decimal, sarText} = await import('../../client/src/finance/reviewDesk.mjs');
  assert.equal(sarText(9007199254740990,true),'90,071,992,547,409.90');
  assert.equal(decimal(-9007199254740990),'-90071992547409.90');
  assert.equal(decimal(9007199254740991),'90071992547409.91');
  assert.equal(decimal(1234),12.34);
  assert.equal(decimal(null),'');
  assert.equal(sarText(-1),'-0.01');
  assert.equal(sarText(0,true),'0.00');
  assert.throws(() => decimal(9007199254740992));
});
