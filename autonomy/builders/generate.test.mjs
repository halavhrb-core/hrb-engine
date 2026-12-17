import {test} from "node:test";
import assert from "node:assert/strict";
import { compileApp, parseDescription, digest } from "./generate.mjs";

const context={tenant:"test-a",author:"author-1",budgetHalalas:0};
const description="المستخلصات | رقم العقد:نص | التاريخ:تاريخ | الكمية:عدد | سعر الوحدة:مال | الإجمالي:حاصل(3,4)";
const bundle=compileApp(description,context);
const generated=await import("data:text/javascript;base64,"+Buffer.from(bundle.files["app.mjs"]).toString("base64"));
const editor={tenant:context.tenant,role:"editor"}, other={tenant:"test-b",role:"editor"};
const row={f1:"test",f2:"2026-12-17",f3:"5",f4:"11.88"};

test("22 deterministic compilation and exact receipt bind all artifacts",()=>{
  assert.deepEqual(bundle,compileApp(description,context));
  assert.equal(bundle.receiptDigest,digest(JSON.stringify(bundle.receipt)));
  for(const [path,value] of Object.entries(bundle.files))assert.equal(bundle.receipt.files[path],digest(value));
  assert.equal(bundle.receipt.buildDigest,digest(JSON.stringify(bundle.receipt.files)));
  assert.equal(bundle.receipt.approval,"PENDING_INDEPENDENT_REVIEW");
  assert.equal(bundle.receipt.impact.published,false);
});
test("22 typed input grammar, duplicate names, inaccessible operands and untrusted markup",()=>{
  for(const invalid of ["bad","a | ID:text | id:text","a | <x>:text","</script> | value:number","a | a:multiply(2,3)","أ | أ:عدد | أ:مال","a | bad:boolean","a | b:date:invalid"])
    assert.throws(()=>parseDescription(invalid));
});
test("30 rendered program enforces tenant, writer and replay rules",()=>{
  const app=generated.open();
  const result=app.create(editor,"one",row);
  assert.equal(result.values.f5,5940);
  result.values.f5=0;
  assert.equal(app.list(editor)[0].f5,5940);
  assert.deepEqual(app.list(other),[]);
  assert.deepEqual(app.list({...editor,role:"viewer"}),app.list(editor));
  assert.throws(()=>app.create({...editor,role:"viewer"},"one",row),/FORBIDDEN/);
  assert.throws(()=>app.list({...editor,role:"constructor"}),/FORBIDDEN/);
  assert.throws(()=>app.create({...editor,role:["editor"]},"two",row),/FORBIDDEN/);
  assert.equal(app.create(editor,"one",row).created,false);
  assert.throws(()=>app.create(editor,"one",{...row,f3:"4"}),/REPLAY_CONFLICT/);
  assert.equal(app.list(editor).length,1);
});
test("30 invalid dates, cents, integer overflow and injected calculated fields fail closed",()=>{
  const app=generated.open();
  for(const patch of [{f2:"2026-02-29"},{f3:"1.5"},{f4:"1e4"},{f3:"999999999",f4:"999999999"},{f5:"0"},{extra:"outside"},{f1:null}])
    assert.throws(()=>app.create(editor,"r",{...row,...patch}));
  assert.deepEqual(app.list(editor),[]);
});
test("32 tenant and author attribution, zero external spend, no self-publish",()=>{
  assert.equal(bundle.receipt.externalCostHalalas,0);
  assert.equal(bundle.receipt.tenantDigest,digest(context.tenant));
  assert.equal(bundle.receipt.authorDigest,digest(context.author));
  assert.equal(bundle.receipt.sourceDigest,digest(description));
  assert.notEqual(bundle.receiptDigest,compileApp(description,{...context,tenant:"other"}).receiptDigest);
  for (const override of [{tenant:""},{author:""},{budgetHalalas:1},{budgetHalalas:-1},{approved:true}])
    assert.throws(()=>compileApp(description,{...context,...override}));
});
