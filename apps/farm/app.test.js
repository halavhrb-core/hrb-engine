import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyFile, restore, flags, add, seasonTotals } from "./app.js";

// Synthetic values for isolated tests, never included in the public output.
const cycle = {code:"c١", farm:"A", field:"B", crop:"قمح", planted:"2024-02-29",
  expected:"2024-05-05", irrigation:"PIVOT", cultivation:"SEASONAL"};
const sample = {code:"C1",id:"P1",time:"2024-04-01T13:00",pump:"on",soil:"٥٠٫٢",
  low:"30",high:"70",tank:"15",capacity:"20",flow:"100"};
const harvest = {code:"C1",batch:"b1",kg:"٢٫٥",day:"2024-05-01"};
function setup() {
  const file = emptyFile();
  add(file,"cycles",cycle);
  return file;
}
test("Farm file round trip retains the linked field, cycle, reading and harvest", () => {
  const file = setup();
  add(file,"readings",sample);
  add(file,"harvests",harvest);
  assert.equal(file.readings[0].soil,"50.2");
  assert.equal(file.harvests[0].kg,"2.5");
  assert.deepEqual(flags(file.readings[0]),[]);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(file))),file);
});
test("Reject duplicate records and inconsistent field/cycle links", () => {
  const file = setup();
  assert.throws(()=>add(file,"cycles",{...cycle,code:"C1"}));
  for (const [kind,row] of [["readings",sample],["harvests",harvest]]) {
    assert.throws(()=>add(file,kind,{...row,code:"D1"}));
    add(file,kind,row);
    assert.throws(()=>add(file,kind,row));
    assert.equal(file[kind].length,1);
  }
  assert.throws(()=>restore({...file,cycles:[]}));
  assert.throws(()=>restore({...file,hrbFile:"another"}));
  assert.throws(()=>restore({...file,cycles:[{...cycle,irrigation:"__proto__"}]}));
});
test("Soil, pump, tank and flow alerts stay advisory", () => {
  assert.equal(flags({...sample,soil:"10",flow:"0",tank:"0"}).length,3);
  assert.equal(flags({...sample,soil:"80",pump:"off"}).length,2);
});
test("Reject impossible and out-of-order dates, readings and quantities", () => {
  const file = setup();
  for (const data of [{soil:"101"},{low:"90"},{capacity:"1"},{flow:"-1"},
    {time:"2024-02-01T10:00"},{time:"2024-03-01T24:00"},{time:"2024-04-01T13:01"}]) {
    assert.throws(()=>add(file,"readings",{...sample,...data},"2024-04-01T13:00"));
  }
  for (const data of [{kg:"0"},{day:"2024-02-30"},{day:"2023-01-01"},{day:"2025-02-01"}])
    assert.throws(()=>add(file,"harvests",{...harvest,...data},"2024-10-01T13:00"));
  assert.throws(()=>add(file,"cycles",{...cycle,code:"C2",expected:"2023-01-01"}));
  assert.deepEqual(file,setup());
});
test("Standalone products do not appear in farm navigation, forms or scripts", () => {
  for (const file of ["app.js","styles.css","index.html"]) {
    const body = readFileSync(new URL(file,import.meta.url),"utf8");
    assert.doesNotMatch(body,/https?:\/\/|fetch\(|localStorage|innerHTML|\.hrb\.it\.com|HRB (Ledger|Office|Sawti)|(?:href|src)="\//i);
  }
});
test("Farm season records migrate, validate and round-trip without mixing products", () => {
  const file = restore({hrbFile:"hrb-farm",version:1,cycles:[cycle],readings:[],harvests:[]});
  assert.deepEqual(file, setup());
  const record = {code:"C1",day:"2024-03-01",name:"A"};
  for (const [kind,data,invalid] of [
    ["supplies",{unit:"كجم",qty:"٢٫٥"},{qty:"-1"}],
    ["costs",{type:"مصروف",amount:"١٫٢٠"},{amount:"0.005"}],
    ["labor",{hours:"7",workers:"3"},{workers:"2.5"}],
    ["cameras",{status:"واضحة"},{name:"rtsp://camera"}]
  ]) {
    add(file,kind,{...record,...data});
    for (const bad of [invalid,{code:"another"},{day:"2024-01-15"}])
      assert.throws(()=>add(file,kind,{...record,...data,...bad}));
    assert.equal(file[kind].length,1);
  }
  assert.deepEqual(restore(JSON.parse(JSON.stringify(file))),file);
  assert.throws(()=>restore({...file,version:1}));
});

test("Season totals use integer halalas and never include another field's draft", () => {
  const file = setup();
  add(file,"cycles",{...cycle,code:"C2"});
  const record = {name:"A",day:"2024-04-01",type:"مصروف",code:"C1"};
  add(file,"costs",{...record,amount:"٠٫١٠"});
  add(file,"costs",{...record,amount:"0.20"});
  add(file,"costs",{...record,type:"إيراد",amount:"0.31"});
  add(file,"costs",{...record,code:"C2",amount:"500"});
  assert.deepEqual(seasonTotals(file.costs,"C1"),{income:31,expense:30,net:1});
  assert.deepEqual(seasonTotals(file.costs,"C2"),{income:0,expense:50000,net:-50000});
});
