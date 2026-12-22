const test = require("node:test");
const assert = require("node:assert/strict");
const {accountReport,accountTypesMatch,balanceLabel,cents} = require("./app.js");
const journal = [
  {date:"2026-01-02",memo:"ب",rows:[
    {account:"Cash",type:"cash",debit:0,credit:230},
    {account:"C",type:"receivable",debit:230,credit:0}]},
  {date:"2026-01-01",memo:"أ",rows:[
    {account:"cash",type:"cash",debit:500,credit:0},
    {account:"A",type:"payable",debit:0,credit:500}]}
];
test("Journal views project explicit classifications in date order without mutating entries", () => {
  assert.equal(accountReport(journal,"all").length,3);
  assert.equal(accountReport(journal,"receivable")[0].balance,230n);
  assert.equal(accountReport(journal,"payable")[0].balance,-500n);
  const cash = accountReport(journal,"cash")[0];
  assert.deepEqual(cash.movements.map(m => m.balance),[500n,270n]);
  assert.equal(journal[0].memo,"ب");
  assert.equal(accountTypesMatch(journal,[{account:"CASH",type:"general"}]),false);
  assert.equal(accountTypesMatch(journal,[{account:"CASH",type:"cash"}]),true);
});
test("Cumulative balances retain exact halalas beyond the safe number range", () => {
  assert.equal(cents("١٫٥"),150);
  assert.equal(balanceLabel(-1234567890123456789n),"12,345,678,901,234,567.89 ر.س دائن");
});
