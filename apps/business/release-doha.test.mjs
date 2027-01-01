import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publish, currentRevision, mapVersion, buildRecipe, buildDigest, imageRepo } from './release-doha.mjs';

const sha='b'.repeat(40);
const current='hrb-engine-old',target='hrb-engine-test';
const url='https://test---hrb-engine-example.a.run.app';
const buildId='12345678-1234-1234-1234-123456789abc';
const repo='me-central1-docker.pkg.dev/halavhrb/hrb/hrb-engine';
const key='projects/halavhrb/secrets/VITE_GOOGLE_MAPS_BROWSER_KEY/versions/3';
const stateOf=revision=>({status:{traffic:[{revisionName:revision,percent:100},{revisionName:target,tag:'test',url}]}});
function trial(){
  const changes=[];
  const options={
    sha,buildId,current,target,url,head:()=>sha,probe:async()=>{},
    version:async()=>({commit:sha,assetDigest:'a'.repeat(64),buildId}),
    state:()=>stateOf(changes.at(-1)??current),
    switchTo:r=>changes.push(r),
  };
  return {options,changes};
}

test('Doha uses the current regional repository, Business image and a pinned BuildKit browser credential',()=>{
  assert.equal(imageRepo(repo+':latest'),repo);
  assert.equal(imageRepo(repo+'@sha256:'+'f'.repeat(64)),repo);
  for (const invalid of [repo.replace('me-central1','europe-west1'),repo.replace('halavhrb','other'),repo+'/..'])
    assert.throws(()=>imageRepo(invalid));
  const plan=buildRecipe(repo,sha,key);
  assert.equal(plan.steps.length,1);
  assert(plan.steps[0].args.includes('--build-arg=VITE_HRB_APP_SCOPE=business'));
  assert(plan.steps[0].args.includes('--file=Dockerfile.hrb705'));
  assert(plan.steps[0].args.includes('--secret=id=hrbmap,env=HRB_BROWSER_MAP'));
  assert.equal(plan.availableSecrets.secretManager[0].versionName,key);
  assert.throws(()=>buildRecipe(repo,sha,key.replace('3','latest')));
});
test('No ambiguous binding, server-side key, or secret from another project',()=>{
  const browser={versionName:key};
  assert.deepEqual(mapVersion([browser]),{name:'VITE_GOOGLE_MAPS_BROWSER_KEY',version:'3'});
  for(const refs of [[],[browser,browser],[{versionName:key.replace('BROWSER','SERVER')}],[{versionName:key.replace('halavhrb','other')}]])
    assert.throws(()=>mapVersion(refs));
});
test('Only the digest of the exact successful build is used',()=>{
  const digest='sha256:'+'e'.repeat(64);
  const build={status:'SUCCESS',id:buildId,results:{images:[{name:repo+':'+sha+'-'+buildId,digest}]}};
  assert.equal(buildDigest(build,repo,sha),digest);
  assert.throws(()=>buildDigest({...build,status:'FAILURE'},repo,sha));
  assert.throws(()=>buildDigest(build,repo,'f'.repeat(40)));
});
test('Candidate must pass before traffic moves',async()=>{
  const {options,changes}=trial();
  await assert.rejects(publish({...options,head:()=>''}));
  await assert.rejects(publish({...options,probe:async()=>{throw Error('readiness')}}));
  await assert.rejects(publish({...options,version:async()=>({commit:sha,buildId:'wrong'})}));
  assert.deepEqual(changes,[]);
  assert.equal((await publish(options)).sha,sha);
  assert.deepEqual(changes,[target]);
});
test('Do not override a concurrent release or a traffic split',async()=>{
  const {options,changes}=trial();
  assert.throws(()=>currentRevision({status:{traffic:[{revisionName:current,percent:50},{revisionName:target,percent:50}]}}));
  await assert.rejects(publish({...options,state:()=>stateOf('hrb-engine-other')}));
  await assert.rejects(publish({...options,state:()=>({status:{traffic:[{revisionName:current,percent:100}]}})}));
  assert.deepEqual(changes,[]);
});
test('Different public artifact or failed public response causes exact rollback',async()=>{
  for(const failure of ['asset','http','traffic']){
    const {options,changes}=trial();
    if (failure==='asset') options.version=async address=>({commit:sha,buildId,assetDigest:address===url?'a'.repeat(64):'b'.repeat(64)});
    if (failure==='http') options.probe=async address=>assert.equal(address,url);
    if (failure==='traffic') options.state=()=>stateOf(current);
    await assert.rejects(publish(options));
    assert.deepEqual(changes,failure==='traffic' ? [target] : [target,current]);
  }
});

test('Reject concurrent redirection without overriding the other release', async()=>{
  const {options,changes}=trial();
  options.state=()=>stateOf(changes.length ? 'hrb-engine-operator' : current);
  await assert.rejects(publish(options));
  assert.deepEqual(changes,[target]);
});
