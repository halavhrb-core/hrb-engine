import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promote,verify } from './promote.mjs';
const sha='b'.repeat(40);
const current='hrb-engine-before',target='hrb-engine-after';
const url='https://test---hrb-engine-test.a.run.app';
function caseFor(changes){
  return {current,target,sha,url,upstream:()=>sha,probe:async()=>{},switchTo:r=>changes.push(r)};
}
test('only the pinned business revision can be promoted',async()=>{
  const changes=[];
  await assert.rejects(promote({...caseFor(changes),target:'hrb-office-1'}));
  await assert.rejects(promote({...caseFor(changes),upstream:()=>''}));
  await assert.rejects(promote({...caseFor(changes),probe:async()=>{throw Error('unready')}}));
  assert.deepEqual(changes,[]);
  await promote(caseFor(changes));
  assert.deepEqual(changes,[target]);
});
test('roll back to the exact previous revision on failed public check',async()=>{
  const changes=[];
  await assert.rejects(promote({...caseFor(changes),probe:async address=>assert.equal(address,url)}));
  assert.deepEqual(changes,[target,current]);
});
test('wrong version, shared entry and false green home pages fail verification',async()=>{
  await assert.rejects(verify(url,sha,async()=>new Response('SPA')));
  await assert.rejects(verify('https://example.com',sha));
});
