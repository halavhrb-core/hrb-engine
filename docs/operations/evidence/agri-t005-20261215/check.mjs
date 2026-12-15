// T-005 isolated source/SQL-boundary regression; no PostgreSQL or credentials.
import { readFileSync } from 'node:fs';
const root = new URL('../../../../',import.meta.url);
async function verify(source, dateSource, typesSource, manualSource) {
  const start = '  if (contract.canonicalWrite.table === "crop_cycles") {';
  const end = '  const trackingNumber = requireString(';
  const a=source.indexOf(start), b=source.indexOf(end,a);
  if(a<0||b<0) throw new Error("crop-cycle block not found");
  // Only erase the known type annotations; fail if the source shape changes.
  const dateJs=dateSource.replace('export function cycleDateIssue(plantedAt: unknown, expectedHarvestAt: unknown): string | null','function cycleDateIssue(plantedAt, expectedHarvestAt)').replace('(value: unknown)','(value)');
  const requireJs=typesSource.match(/export function requireString\(value: unknown, field: string\): string \{[\s\S]*?\n\}/)?.[0]?.replace('export function requireString(value: unknown, field: string): string','function requireString(value, field)');
  if(!requireJs)throw new Error("requireString source unavailable");
  const body=source.slice(a,b).replaceAll(' as { id?: number }[]','').replaceAll(' as { id: number }[]','');
  class TRPCError extends Error { constructor({code,message}) { super(message); this.code=code; } }
  const sql=(parts,...values)=>({text:parts.join('?'),values});
  const writer=new Function('sql','TRPCError', dateJs+'\n'+requireJs+'\nreturn async (executor,tenantId,contract,payload)=>{\n'+body+'\n}')(sql,TRPCError);
  const expect=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const checks=[];
  const test=async(name,fn)=>{try{await fn();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:String(e.message??e)})}};
  const data={fieldCode:' plot-a ',cycleCode:'s-1',cropType:'Demo',cultivationMode:'seasonal',plantedAt:'2026-12-14',expectedHarvestAt:'2027-01-01'};
  const active={id:11,tenant:'A',code:'PLOT-A',active:true},inactive={...active,active:false},other={...active,id:99,tenant:'B'};
  async function run(fields,patch={},duplicate=false) {
    const calls=[];
    let answer,error;
    const db={execute:async q=>{
      calls.push(q);
      if(q.text.startsWith('SELECT id FROM farm_fields')){
        expect(q.text.includes('WHERE tenant_id = ? AND field_code = ?'),'missing tenant/code predicate');
        const matches=fields.filter(f=>f.tenant===q.values[0]&&f.code===q.values[1]&&(!q.text.includes('AND is_active = true')||f.active));
        return {rows:matches.slice(0,1).map(f=>({id:f.id}))};
      }
      if(q.text.startsWith('INSERT INTO crop_cycles'))return {rows:duplicate?[]:[{id:22}]};
      if(q.text.startsWith('SELECT id FROM crop_cycles'))return {rows:[{id:23}]};
      throw new Error('unexpected SQL: '+q.text);
    }};
    try{answer=await writer(db,'A',{canonicalWrite:{table:'crop_cycles',targetEntityType:'CROP_CYCLE'}},{...data,...patch})}catch(e){error=e}
    return {calls,answer,error};
  }
  await test('active field creates cycle',async()=>{const r=await run([active]);expect(r.answer?.created===true&&r.answer.targetId===22,'no creation');expect(r.calls.length===2&&r.calls[1].values[2]===11,'wrong field');});
  await test('inactive field rejected before insert',async()=>{const r=await run([inactive]);expect(r.error?.code==='PRECONDITION_FAILED'&&r.error.message==='FARM_FIELD_REFERENCE_NOT_FOUND','inactive accepted');expect(r.calls.length===1,'write attempted');});
  await test('other tenant field rejected',async()=>{const r=await run([other]);expect(r.error?.code==='PRECONDITION_FAILED'&&r.calls.length===1,'cross-tenant accepted');});
  await test('inactive A cannot use active B with same code',async()=>{const r=await run([inactive,other]);expect(r.error?.code==='PRECONDITION_FAILED'&&r.calls.length===1,'incorrect field accepted');});
  await test('missing field rejected',async()=>{const r=await run([]);expect(r.error?.code==='PRECONDITION_FAILED'&&r.calls.length===1,'missing field accepted');});
  await test('active A selected instead of active B',async()=>{const r=await run([other,active]);expect(r.answer?.created===true&&r.calls[1].values[2]===11,'wrong tenant field');});
  await test('existing cycle remains idempotent',async()=>{const r=await run([active],{},true);expect(r.answer?.created===false&&r.answer.targetId===23,'idempotency changed');expect(r.calls[2].values.join(',')==='A,S-1','wrong conflict scope');});
  await test('reversed dates rejected before any SQL',async()=>{const r=await run([active],{expectedHarvestAt:'2026-12-13'});expect(r.error?.message==='EXPECTED_HARVEST_BEFORE_PLANTING'&&r.calls.length===0,'invalid dates reached SQL');});
  await test('invalid date rejected before any SQL',async()=>{const r=await run([active],{plantedAt:'2026-02-29'});expect(r.error?.message==='INVALID_PLANTING_DATE'&&r.calls.length===0,'invalid dates reached SQL');});
  await test('manual and import require active tenant field; import requests row share lock',async()=>{const r=await run([active]);expect(manualSource.includes('f.tenant_id=${ctx.tenantId} AND f.id=${input.fieldId} AND f.is_active=true'),'manual predicate changed');expect(r.calls[0].text.includes('AND is_active = true LIMIT 1 FOR SHARE'),'missing active check or lock');expect(source.includes('database.transaction(async (tx) => {')&&source.includes('const result = await insertCanonicalRecord('),'transaction source changed');});
  return checks;
}
const files=["server/routers/ingestionCore.ts","server/ingestion/cycleDateIssue.ts","server/ingestion/contracts/types.ts","server/routers/agriculture.ts"];
const checks=await verify(...files.map(p=>readFileSync(new URL(p,root),'utf8')));
for(const c of checks) console.log((c.pass?'PASS ':'FAIL ')+c.name+(c.error?' — '+c.error:''));
console.log(checks.filter(c=>c.pass).length+'/'+checks.length+' passed');
if(checks.some(c=>!c.pass))process.exitCode=1;
