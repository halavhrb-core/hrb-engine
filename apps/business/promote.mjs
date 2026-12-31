import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const origin = 'https://hrb.it.com';
const branch = 'hrb-phase3-orchestration';
const revision = /^hrb-engine-[a-z0-9-]+$/;
const cli = (tool, args) => execFileSync(tool, args, { encoding:'utf8', stdio:['ignore','pipe','inherit'] }).trim();
export async function verify(url, sha, send=fetch) {
  assert.match(sha,/^[a-f0-9]{40}$/);
  assert(url === origin || /^https:\/\/[a-z0-9-]+---hrb-engine-[a-z0-9.-]+\.run\.app$/.test(url));
  const signal = AbortSignal.timeout(5000);
  async function read(path,status=200) {
    const r=await send(url+path,{redirect:'manual',cache:'no-store',signal});
    assert.equal(r.status,status,path);
    if(status!==200) return;
    if(path.startsWith('/api/') || path==='/ready') return r.json();
    assert.equal(r.headers.get('x-hrb-app-scope'),'business',path);
    const page=await r.text();
    assert.equal(page.match(/<meta name="hrb-app-scope" content="business">/g)?.length,1);
    assert.match(page,/HRB Business/);
  }
  const [v,r,h]=await Promise.all([read('/api/version'),read('/ready'),read('/api/health'),read('/'),read('/login'),
    read('/sectors/agriculture',404),read('/office',404)]);
  assert(r.ready && h.ok && h.service==='hrb-engine');
  for(const name of ['database','release_identity','maps_browser','maps_server','microsoft_identity'])
    assert(r.dependencies.some(d=>d.name===name&&d.state==='ok'),name);
  for(const meta of [v,r.release]){
    assert.equal(meta.branch,branch);
    assert.equal(meta.commit,sha);
    assert.equal(meta.canonicalHead,sha);
    assert.equal(meta.canonicalAligned,true);
  }
}
export async function promote({current,target,sha,url,upstream,switchTo,probe=verify}) {
  assert.match(target,revision);
  assert.match(current,revision);
  assert.notEqual(target,current);
  assert.notEqual(url,origin);
  assert.equal(await upstream(),sha);
  await probe(url,sha);
  assert.equal(await upstream(),sha);
  try {
    await switchTo(target);
    await probe(origin,sha);
  } catch(error) {
    await switchTo(current);
    throw error;
  }
}
if (import.meta.main) {
  assert.equal(process.argv.length,2);
  assert.equal(process.env.VITE_HRB_APP_SCOPE ?? 'business','business');
  const git=(...args)=>cli('git',args);
  assert.match(git('remote','get-url','origin'),/^(?:https:\/\/github\.com\/|git@github\.com:)halavhrb-core\/hrb-engine(?:\.git)?$/);
  assert.equal(git('symbolic-ref','--short','HEAD'),branch);
  const sha=git('rev-parse','HEAD');
  const run=(...args)=>cli('gcloud',['run','services',...args,'--project=halavhrb','--region=me-central1','--quiet']);
  const {traffic}=JSON.parse(run('describe','hrb-engine','--format=json')).status;
  const current=traffic.find(t=>t.percent===100)?.revisionName;
  const target=process.env.HRB_BUSINESS_REVISION;
  const url=traffic.find(t=>t.tag&&t.revisionName===target)?.url;
  await promote({current,target,sha,url,
    upstream:()=>git('ls-remote','--exit-code','origin','refs/heads/'+branch).split(/\s/)[0],
    switchTo:r=>run('update-traffic','hrb-engine','--to-revisions='+r+'=100')});
  console.log('HRB Business SHA_MATCH',sha);
}
