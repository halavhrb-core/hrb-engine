/** Invoked from scripts/build-hrb705-image.sh --publish-doha APPROVED_SHA.
 * Use the committed allowlist, not the operator's working tree. Google Cloud
 * credentials stay with gcloud. Only the browser Maps secret is mounted by BuildKit.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promote, verify } from './promote.mjs';
import { deliveryPlan, verifyDeliveryMethods } from './madar-delivery.mjs';

const project = 'halavhrb';
const region = 'me-central1';
const service = 'hrb-engine';
const branch = 'hrb-phase3-orchestration';
const origin = 'https://hrb.it.com';
const commitPattern = /^[0-9a-f]{40}$/;
const revisionPattern = /^hrb-engine-[a-z0-9-]+$/;
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const prefix = 'me-central1-docker.pkg.dev/halavhrb/';
const regional = ['--project='+project, '--region='+region, '--quiet'];
const cli = (cmd, ...args) => execFileSync(cmd,args,{
  encoding:'utf8',stdio:['ignore','pipe','inherit'],maxBuffer: 8*1024*1024,
}).trim();

// Opt-in binding for the isolated Madar candidate. Never enable the general
// Google sign-in secret as a side effect of adding read access in Elias.
export function ownerSecretBinding(version) {
  if (version === undefined) return [];
  assert.match(version,/^[1-9][0-9]{0,17}$/, 'Use a pinned Google client secret version');
  return ['--update-secrets=HRB_OWNER_GOOGLE_CLIENT_SECRET=GOOGLE_CLIENT_SECRET:'+version];
}

export function currentRevision(metadata) {
  const rows = metadata.status.traffic.filter(t => Number(t.percent) > 0);
  assert.equal(rows.length,1,'Cannot replace split traffic');
  assert.equal(Number(rows[0].percent),100);
  assert.match(rows[0].revisionName,revisionPattern);
  return rows[0].revisionName;
}

export function imageRepo(image) {
  const repo = image.replace(/(?:@sha256:[0-9a-f]{64}|:[A-Za-z0-9_.-]+)$/, '');
  assert(repo.startsWith(prefix) && /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_.-]*(\/[a-z0-9][a-z0-9_.-]*)*$/.test(repo.slice(prefix.length)), 'Unexpected image repository');
  return repo;
}

export function buildRecipe(repo,sha,browserSecret) {
  assert.match(sha,commitPattern);
  assert.equal(repo,imageRepo(repo));
  assert.match(browserSecret,/^projects\/(?:halavhrb|933480943206)\/secrets\/[A-Za-z0-9_-]+\/versions\/[1-9][0-9]*$/);
  const image = repo+':'+sha+'-$BUILD_ID';
  return {
    timeout:'1800s', images:[image],
    availableSecrets:{secretManager:[{versionName:browserSecret,env:'HRB_BROWSER_MAP'}]},
    steps:[{
      name:'gcr.io/cloud-builders/docker',id:'build-and-test-business',
      env:['DOCKER_BUILDKIT=1'],secretEnv:['HRB_BROWSER_MAP'],
      args:['build','--platform=linux/amd64','--file=Dockerfile.hrb705',
        '--build-arg=VITE_HRB_APP_SCOPE=business','--build-arg=HRB_COMMIT='+sha,
        '--secret=id=hrbmap,env=HRB_BROWSER_MAP','--tag='+image,'.'],
    }],
  };
}

export function mapVersion(bindings) {
  const matches = bindings.filter(s => /\/secrets\/(?:[a-z0-9_-]*[-_])?maps?[-_]browser(?:[-_](?:api[-_])?key)?\/versions\/(?:latest|[1-9]\d*)$/i.test(s.versionName));
  assert.equal(matches.length,1,'Need exactly one verified browser Maps secret binding from the running build');
  const m = matches[0].versionName.match(/^projects\/(halavhrb|933480943206)\/secrets\/([a-zA-Z0-9_-]+)\/versions\/(latest|[1-9]\d*)$/);
  assert(m,'Unexpected secret project');
  return {name:m[2],version:m[3]};
}

export function buildDigest(build,repo,sha) {
  assert.equal(build.status,'SUCCESS');
  assert.match(build.id,idPattern);
  const image = build.results.images.find(i=>i.name===repo+':'+sha+'-'+build.id);
  assert.match(image?.digest,/^sha256:[a-f0-9]{64}$/);
  return image.digest;
}

const gcloud = (...args) => cli('gcloud',...args,...regional);
const describe = () => JSON.parse(gcloud('run','services','describe',service,
  '--format=json(metadata.generation,status.traffic,status.latestReadyRevisionName,status.latestCreatedRevisionName)'));
const git = (...args) => cli('git',...args);
const upstream = () => git('ls-remote','--exit-code','origin','refs/heads/'+branch).split(/\s/)[0];

async function readVersion(url) {
  const response = await fetch(url+'/api/version',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  assert.equal(response.status,200);
  const v = await response.json();
  assert.equal(v.service,service);
  assert.equal(v.branch,branch);
  assert.match(v.commit,commitPattern);
  assert.match(v.buildId,idPattern);
  assert.match(v.assetDigest,/^[0-9a-f]{64}$/);
  return v;
}

export async function publish({sha,buildId,current,target,url,state,switchTo,head,probe=verify,version=readVersion}) {
  assert.match(buildId,idPattern);
  assert.match(sha,commitPattern);
  assert.match(url,/^https:\/\/[a-z0-9-]+---hrb-engine-[a-z0-9.-]+\.run\.app$/);
  let digest;
  let attempted = false;
  await promote({sha,current,target,url,upstream:head,
    switchTo:revision=>{
      if (revision===target) {
        const check=state();
        assert.equal(currentRevision(check),current,'Traffic changed before promotion');
        assert(check.status.traffic.some(row=>row.revisionName===target && row.tag && row.url===url),'Tag changed before promotion');
        attempted = true;
      } else if (!attempted) {
        // A guard failed before our first write. Leave the other rollout alone.
        return;
      } else {
        const active=currentRevision(state());
        if (active===current) return;
        assert.equal(active,target,'A different release is serving. Do not overwrite it.');
      }
      return switchTo(revision);
    },
    probe:async (address,expected)=>{
      const [,v] = await Promise.all([probe(address,expected),version(address)]);
      assert.equal(v.buildId,buildId);
      assert.equal(v.commit,sha);
      if (address===origin) {
        assert.equal(v.assetDigest,digest);
        assert.equal(currentRevision(state()),target);
      } else digest=v.assetDigest;
    },
  });
  return {sha,buildId,target,previous:current,assetDigest:digest,origin,region};
}

async function run(dir,sha) {
  assert.match(sha,commitPattern);
  assert.equal(realpathSync(resolve(dir,'apps/business')),import.meta.dirname);
  assert.match(git('remote','get-url','origin'),/^(?:https:\/\/github\.com\/|git@github\.com:)halavhrb-core\/hrb-engine(?:\.git)?$/);
  assert.equal(git('symbolic-ref','--short','HEAD'),branch);
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.equal(upstream(),sha);
  for (const file of ['hrb-source-sha','hrb-canonical-ref']) assert.equal(readFileSync(join(dir,file),'utf8').trim(),sha);
  // Optional owner UI destination, pinned by the release operator. Never put it in client assets or build inputs.
  const ownerEnv = {};
  if (process.env.HRB_OWNER_ELIAS_URL) {
    const { eliasOwnerLink } = await import('../../server/_core/eliasOwnerLink.ts');
    const { eliasUrl } = eliasOwnerLink(process.env.HRB_OWNER_ELIAS_URL);
    assert(eliasUrl, 'Invalid owner agent destination');
    ownerEnv.HRB_OWNER_ELIAS_URL = eliasUrl;
  }
  const version=process.env.HRB_OWNER_GOOGLE_SECRET_VERSION;
  const ownerSecrets=ownerSecretBinding(version);
  if (ownerSecrets.length) {
    const status=cli('gcloud','secrets','versions','describe',version,'--secret=GOOGLE_CLIENT_SECRET',
      '--project='+project,'--format=value(state)');
    assert.equal(status,'ENABLED','Pinned Google client secret is unavailable');
  }
  const delivery = deliveryPlan(process.env.HRB_MADAR_PROVIDER_VERSIONS,sha);
  if (delivery.pins.length) {
    const bindings = [];
    for (const {name,version} of delivery.pins) {
      const status=cli('gcloud','secrets','versions','describe',version,'--secret='+name,
        '--project='+project,'--format=value(state)');
      assert.equal(status,'ENABLED','Selected provider version is unavailable');
      bindings.push(name+'='+name+':'+version);
    }
    ownerSecrets[0]=(ownerSecrets.length ? ownerSecrets[0]+',' : '--update-secrets=')+bindings.join(',');
    Object.assign(ownerEnv,delivery.env);
  }
  const before = describe();
  const current = currentRevision(before);
  const live = await readVersion(origin);
  await verify(origin,live.commit);
  if (live.commit===sha) { console.log('Already live',sha); return; }
  for (const pending of [before.status.latestReadyRevisionName,before.status.latestCreatedRevisionName])
    assert.equal(pending,current,'Serving '+current+' differs from '+pending+'. Review the pending template before deploying.');
  assert(before.metadata.generation);
  const oldImage = gcloud('run','revisions','describe',current,'--format=value(spec.containers[0].image)');
  const repo = imageRepo(oldImage);
  const previous = JSON.parse(gcloud('builds','describe',live.buildId,'--format=json(status,availableSecrets.secretManager)'));
  assert.equal(previous.status,'SUCCESS');
  const ref=mapVersion(previous.availableSecrets?.secretManager || []);
  const pin=JSON.parse(cli('gcloud','secrets','versions','describe',ref.version,'--secret='+ref.name,
    '--project='+project,'--format=json(name,state)'));
  assert.equal(pin.state,'ENABLED');
  assert.equal(pin.name.split('/')[3],ref.name);
  const recipe=buildRecipe(repo,sha,pin.name);
  const file=join(dir,'doha-build.json');
  writeFileSync(file,JSON.stringify(recipe),{flag:'wx'});
  console.log('Building',sha,region,'current revision',current);
  const buildId=gcloud('builds','submit',dir,'--config='+file,'--default-buckets-behavior=regional-user-owned-bucket',
    '--suppress-logs','--format=value(id)');
  assert.match(buildId,idPattern);
  console.log('Cloud Build',buildId);
  const built=JSON.parse(gcloud('builds','describe',buildId,'--format=json(id,status,results.images)'));
  assert.equal(built.id,buildId);
  const digest=buildDigest(built,repo,sha);
  assert.equal(upstream(),sha);
  const after=describe();
  assert.equal(currentRevision(after),current);
  assert.equal(after.metadata.generation,before.metadata.generation,'Service changed during build');
  const suffix='b-'+sha.slice(0,8)+'-'+buildId.slice(0,8);
  const target=service+'-'+suffix;
  assert(!after.status.traffic.some(t=>t.tag===suffix));
  const env={...ownerEnv,HRB_RELEASE_COMMIT:sha,HRB_BUILD_ID:buildId,HRB_CANONICAL_BRANCH:branch,
    HRB_RELEASE_BRANCH:branch,HRB_APP_SCOPE:'business',VITE_HRB_APP_SCOPE:'business',HRB_REPO_DIR:'/opt/hrb-engine'};
  gcloud('run','services','update',service,'--image='+repo+'@'+digest,'--no-traffic','--tag='+suffix,
    '--revision-suffix='+suffix,...ownerSecrets,'--update-env-vars='+Object.entries(env).map(([k,v])=>k+'='+v).join(','));
  try {
    const candidate=describe();
    assert.equal(currentRevision(candidate),current);
    const url=candidate.status.traffic.find(t=>t.tag===suffix&&t.revisionName===target)?.url;
    assert.equal(candidate.status.latestReadyRevisionName,target);
    const deployed=gcloud('run','revisions','describe',target,'--format=value(status.imageDigest)');
    assert.equal(deployed,repo+'@'+digest);
    console.log('Candidate',target,'No traffic. Rollback revision',current);
    const receipt=await publish({sha,buildId,current,target,url,state:describe,head:upstream,
      probe: async (address,expected) => {
        await verify(address,expected);
        await verifyDeliveryMethods(address,delivery.methods);
      },
      switchTo:revision=>{
        gcloud('run','services','update-traffic',service,'--to-revisions='+revision+'=100');
        if(revision===current) assert.equal(currentRevision(describe()),current,'Verify rollback immediately');
      }});
    console.log('VERIFIED',JSON.stringify({...receipt,imageDigest:digest,at:new Date().toISOString()}));
  } finally {
    // Remove only the temporary tag that we assigned to this revision.
    const final=describe();
    if (final.status.traffic.some(t=>t.tag===suffix && t.revisionName===target))
      gcloud('run','services','update-traffic',service,'--remove-tags='+suffix);
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  await run(process.argv[2],process.argv[3]);
}
