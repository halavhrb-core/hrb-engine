import { execute } from '../sectors/index.mjs'
import {check,sha,text,uint} from '../sectors/primitives.mjs'

const handlers=new Map([[18,'spare-parts-procurement'],[19,'hr'],[21,'manufacturing'],[28,'coordinator']])
function prepare(tenant,id,source,capability,input){
 const agent=handlers.get(capability)
 check(agent && typeof id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id),'UNKNOWN_REQUEST')
 check(input.tenantId===tenant && input.synthetic===true,'ISOLATED_INPUT_REQUIRED')
 const computed=execute(agent,input,{tenantId:tenant}),r=computed.result
 let cost
 if(capability===18){
  check(input.currency==='SAR'&&r.preferred&&r.offers.length>=3,'NO_VALID_BID')
  cost=r.preferred.total
 }else if(capability===19){
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period),'INVALID_PERIOD')
  cost=r.journal.reduce((n,row)=>uint(n+row.gross),0)
 }else if(capability===21)cost=r.cost
 else cost=0 // plan only, no dispatch
 return {tenant,id,source:text(source),capability,input,computed,cost:uint(cost),currency:'SAR',unit:'halala'}
}

async function transaction(pool,tenant,role,fn){
 const c=await pool.connect()
 try{
  await c.query('BEGIN')
  await c.query('SET LOCAL search_path=hrb_decision,pg_catalog')
  const {rows:[identity]}=await c.query("SELECT current_database() db,session_user principal,set_config('hrb.approval_tenant',$1,true)",[tenant])
  check(identity.db.endsWith('_test')&&['lab-a','lab-b'].includes(tenant),'TEST_DB_ONLY')
  // Never take an owner, approver or membership assertion from the input body.
  const {rowCount}=await c.query('SELECT FROM member WHERE tenant=$1 AND principal=session_user AND role=$2 AND active',[tenant,role])
  check(rowCount===1,'UNVERIFIED_ROLE')
  const value=await fn(c,identity.principal)
  await c.query('COMMIT')
  return value
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
export function propose(pool,tenant,{id,source,capability,input}){
 return transaction(pool,tenant,'owner',async(c,maker)=>{
  const draft=prepare(tenant,id,source,capability,structuredClone(input))
  const payload=JSON.stringify(draft),digest=sha(payload)
  await c.query('INSERT INTO proposal(tenant,id,maker,payload,digest) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[tenant,id,maker,payload,digest])
  const {rows:[s]}=await c.query('SELECT digest,maker FROM proposal WHERE tenant=$1 AND id=$2',[tenant,id])
  check(s?.digest===digest&&s.maker===maker,'REPLAY_CONFLICT')
  return {id,digest,draft}
 })
}

async function apply(c,d){
 const {input:x,computed:{result:r},tenant,id,capability}=d
 const write=(sql,...args)=>c.query(sql,[tenant,id,...args])
 if(capability===18){
  for(const o of r.offers)await write('INSERT INTO bid VALUES($1,$2,$3,$4,$5,$6,$7,$8)',o.document,o.supplier,o.source,o.date,o.total,o.document===r.preferred.document)
 }else if(capability===19){
  for(const v of r.journal){
   await write('INSERT INTO payroll VALUES($1,$2,$3,$4,$5,$6,$7,$8)',v.employee,x.period,v.base,v.gross,v.deductions,v.net)
   for(const [account,debit,credit] of [['wages',v.gross,0],['payable',0,v.net],['withheld',0,v.deductions]]){
    if(debit||credit)await write('INSERT INTO journal VALUES($1,$2,$3,$4,$5,$6)',v.employee,account,debit,credit)
   }
  }
  const {rows:[balance]}=await write('SELECT sum(debit) debit,sum(credit) credit FROM journal WHERE tenant=$1 AND id=$2')
  check(balance.debit===balance.credit&&Number(balance.debit)===d.cost,'UNBALANCED')
 }else if(capability===21){
  const moves=x.recipe.map((m,i)=>[m.sku,m.stock,-m.issued,r.materials[i].remaining,r.materials[i].variance])
  check(!moves.some(v=>v[0]==='finished'),'SKU_COLLISION')
  moves.push(['finished',x.finishedQty,x.goodUnits,r.finishedQty,0])
  for(const [sku,before,delta,after,variance] of moves){
   const {rowCount}=await c.query('UPDATE stock SET qty=qty+$4 WHERE tenant=$1 AND sku=$2 AND qty=$3',[tenant,sku,before,delta])
   check(rowCount===1,'STALE_STOCK')
   await write('INSERT INTO movement(tenant,id,sku,before_qty,delta,after_qty,variance) VALUES($1,$2,$3,$4,$5,$6,$7)',sku,before,delta,after,variance)
  }
 }else{
  for(const row of r.schedule)await write('INSERT INTO schedule VALUES($1,$2,$3,$4,$5)',r.project,row.id,row)
 }
}

export function approve(pool,tenant,{id,digest}){
 return transaction(pool,tenant,'approver',async(c,reviewer)=>{
  const {rows:[p]}=await c.query('SELECT * FROM proposal WHERE tenant=$1 AND id=$2',[tenant,id])
  check(p&&p.digest===digest&&sha(p.payload)===digest,'PROPOSAL_MISMATCH')
  check(p.maker!==reviewer,'SELF_APPROVAL')
  check((await c.query("SELECT FROM member WHERE tenant=$1 AND principal=$2 AND role='owner' AND active",[tenant,p.maker])).rowCount===1,'OWNER_REVOKED')
  const {input,source,capability}=JSON.parse(p.payload)
  const d=prepare(tenant,id,source,capability,input)
  check(sha(d)===digest,'STALE_COMPUTATION')
  // Serialize decisions against this tenant's own budget, including zero-cost schedules.
  check((await c.query('SELECT FROM budget WHERE tenant=$1 FOR UPDATE',[tenant])).rowCount===1,'NO_BUDGET')
  const {rows:[previous]}=await c.query('SELECT digest,reviewer FROM decision WHERE tenant=$1 AND id=$2',[tenant,id])
  if(previous){
   check(previous.digest===digest&&previous.reviewer===reviewer,'REPLAY_CONFLICT')
   return {id,digest,replayed:true}
  }
  const charged=await c.query('UPDATE budget SET used=used+$2 WHERE tenant=$1 AND ceiling-used>=$2',[tenant,d.cost])
  check(charged.rowCount===1,'BUDGET_EXCEEDED')
  await c.query('INSERT INTO decision(tenant,id,maker,reviewer,digest,source,capability,cost,impact) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [tenant,id,p.maker,reviewer,digest,source,capability,d.cost,{approvedLocal:true,externalDispatch:false,computed:d.computed.result}])
  await apply(c,d)
  return {id,digest,replayed:false,cost:d.cost,externalDispatch:false}
 })
}
