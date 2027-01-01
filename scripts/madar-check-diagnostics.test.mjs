import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect, workflows} from './madar-check-diagnostics.mjs';

const sha = 'a'.repeat(40);
const root = 'https://api.github.com/repos/halavhrb-core/hrb-engine';
const token = 'placeholder-credential';
const runs = workflows.map((name,i) => ({name, id:i+1, head_sha:sha, head_branch:'hrb-phase3-orchestration', event:'push', conclusion:'failure'}));
const job = run_id => ({ id:run_id+20, run_id, head_sha:sha, conclusion:'failure', steps:[], check_run_url:root+'/check-runs/'+(30+run_id) });
const ok = (payload,next=false) => Response.json(payload, {headers:next ? {link:'<https://bad.invalid/>; rel="next"'} : {}});
const mock = fn => ({token, fetcher:async(url, options) => {
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+token);
  assert.ok(url.href.startsWith(root+'/'));
  return fn(url.pathname.slice(new URL(root).pathname.length),url.searchParams);
}});
const blocked = {annotation_level:'failure',message:'The job was not started because the account is locked due to a billing issue.'};

test('requires a full sha and token before requests',async()=>{
  await assert.rejects(inspect('290d57b',{token}), /expected_full/);
  await assert.rejects(inspect(sha,{token:''}),/set_GH_TOKEN/);
});

test('paginates runs, jobs and annotations without following foreign links or leaking values',async()=>{
  const report = await inspect(sha,mock((p,q)=>{
    const first = q.get('page') === '1';
    if (p === '/actions/runs') {
      assert.equal(q.get('head_sha'),sha);
      return ok({workflow_runs:first?[{...runs[0],id:777,head_sha:'f'.repeat(40)}, {...runs[0],id:0}]:[runs[0]]},first);
    }
    if (p === '/actions/runs/1/jobs') return ok({jobs:first?[job(1)]:[{...job(1),id:999,conclusion:'skipped'}]},first);
    assert.equal(p,'/check-runs/31/annotations');
    return ok(first?[{annotation_level:'failure',message:token}]:[blocked],first);
  }));
  assert.equal(report.checks.length,6);
  assert.equal(report.checks[0].jobs[0].billing,'block_reported_for_this_run');
  assert.equal(report.checks[0].jobs[1].outcome,'skipped');
  assert.equal(report.checks[1].outcome,'not_found');
  assert.equal(report.allPassed,false);
  assert.ok(!JSON.stringify(report).includes(token));
});

test('empty steps do not prove billing. Denied reads and runner errors remain separate',async()=>{
  const report = await inspect(sha,mock((p)=>{
    if (p==='/actions/runs') return ok({workflow_runs:runs});
    if (p.endsWith('/jobs')) {
      const n = Number(p.split('/')[3]);
      const j = job(n);
      if(n===4) j.check_run_url='https://bad.invalid/'+token;
      if(n===5) j.steps=[{started_at:'today',conclusion:'failure'}];
      if(n===6) j.run_id=99;
      return ok({jobs:[j]});
    }
    if(p.includes('/32/')) return new Response(token,{status:403});
    if(p.includes('/33/')) return ok([{annotation_level:'failure',message:'The hosted runner encountered an error.'}]);
    if(p.includes('/35/')) return ok([blocked]);
    return ok([]);
  }));
  const c = report.checks;
  assert.equal(c[0].jobs[0].billing,'unverified');
  assert.equal(c[0].jobs[0].runner,'unknown');
  assert.equal(c[1].jobs[0].error,'http_403');
  assert.equal(c[2].jobs[0].cause,'runner_error_reported');
  assert.equal(c[3].jobs[0].error,'no_verified_check_run');
  assert.equal(c[4].jobs[0].cause,'workflow_step_failed');
  assert.equal(c[5].error,'job_identity_mismatch');
  assert.ok(!JSON.stringify(report).includes(token));
});

test('only all six passing workflows and jobs produce success',async()=>{
  const result=await inspect(sha,mock(p=>p==='/actions/runs'?
    ok({workflow_runs:runs.map(r=>({...r,conclusion:'success'}))}):
    ok({jobs:[{...job(Number(p.split('/')[3])),conclusion:'success'}]})));
  assert.equal(result.allPassed,true);
});
