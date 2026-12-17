import {test} from "node:test";
import assert from "node:assert/strict";
import {AI_BUSINESS_SERVICES} from "../../shared/ai-business-services.ts";
import {prepareLocal,localMode} from "../../shared/growth-local.ts";

test("37 distinct services, synthetic local calculations and drafts, no external effects", t=>{
  let requests=0;
  t.mock.method(globalThis,"fetch",async()=>{requests++;throw Error("External requests denied")});
  assert.equal(new Set(AI_BUSINESS_SERVICES.map(service=>service.id)).size,37);
  const totals={};
  for (const service of AI_BUSINESS_SERVICES) {
    const fields=Object.fromEntries(service.inputFields.map(f=>[f.key,"اختبار "+f.labelAr]));
    const facts={...fields,left:"6",right:"12",period:"2026-12",evidence:"synthetic-01"};
    const objective="تجربة محلية معزولة";
    const result=prepareLocal(service,facts,objective);
    const mode=localMode(service);
    assert.deepEqual(result,prepareLocal(service,facts,objective));
    assert.equal(result.result.localOnly,true);
    assert.equal(result.result.dispatched,false);
    assert.equal(result.approvalRequired,mode==="EXECUTE");
    totals[mode]=(totals[mode]??0)+1;
    if(mode==="OPINION") {
      assert.equal(result.result.metrics.length,4);
      assert.throws(()=>prepareLocal(service,{...facts,evidence:""},objective),/EVIDENCE/);
    } else if(mode==="PREPARE") {
      assert.ok(result.result.artifacts.length);
      assert.ok(result.result.artifacts.every(a=>a.reviewStatus==="DRAFT_REQUIRES_REVIEW" && a.body.trim()));
    } else assert.equal(result.status,"AWAITING_APPROVAL");
    assert.throws(()=>prepareLocal(service,{},objective),/FIELDS/);
  }
  assert.deepEqual(totals,{OPINION:16,PREPARE:11,EXECUTE:10});
  assert.equal(requests,0);
});

import {assertFastContentPipeline, FAST_CONTENT_PIPELINE} from "../../shared/content-production.ts";
test("local captions in the merged content pipeline reject silent external voice",()=>{
  assert.doesNotThrow(()=>assertFastContentPipeline());
  assert.equal(FAST_CONTENT_PIPELINE.find(x=>x.id==="VOICE_CAPTIONS").provider,"HRB_CAPTION");
  assert.throws(()=>assertFastContentPipeline(FAST_CONTENT_PIPELINE.map(x=>
    x.id==="VOICE_CAPTIONS"?{...x,provider:"EXTERNAL_VOICE"}:x)),/SILENT_EXTERNAL/);
});
