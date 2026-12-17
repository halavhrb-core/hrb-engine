// All monetary inputs and postings are integer minor units. Actor, tenant and
// grants come from the trusted caller, never from submitted financial records.
import { createHash } from "node:crypto";

function check(ok, message) { if (!ok) throw Error(message); }
function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(value && typeof value==="object") return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
const hash = value => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const token = x => {
  check(typeof x==="string" && /^[a-zA-Z0-9][-a-zA-Z0-9_:/.]{0,95}$/.test(x),"INVALID_REFERENCE");
  return x;
};
const minor = (x,min=Number.MIN_SAFE_INTEGER) => {
  check(Number.isSafeInteger(x) && x>=min,"INVALID_MINOR_UNITS");
  return x;
};
const amount = (...values) => values.reduce((total,v)=>minor(total+minor(v)),0);
function period(x) {
  check(typeof x==="string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(x),"INVALID_PERIOD");
  return Number(x.slice(0,4))*12+Number(x.slice(-2));
}
function permit(ctx,grant) {
  check(token(ctx.tenant) && token(ctx.user) && Array.isArray(ctx.grants) && ctx.grants.includes(grant),"DENIED");
}
function scoped(ctx,record,currency) {
  check(record?.tenant===ctx.tenant,"FOREIGN_TENANT");
  check(typeof currency==="string" && /^[A-Z]{3}$/.test(currency) && currency===record.currency,"MIXED_CURRENCIES");
}
function unique(records) {
  check(Array.isArray(records) && records.length>0 && records.length<=10000,"MISSING_ROWS");
  check(new Set(records.map(row=>token(row.id))).size===records.length,"DUPLICATE_ROW");
}

// Rolling-origin backtest. Each estimate uses only the preceding k completed months.
export function projectCash(ctx,scenario) {
  permit(ctx,"forecast");
  const {history,currency,opening,budget,revision,window,adjustment}=scenario;
  scoped(ctx,scenario,currency);
  token(scenario.id); minor(revision,1); minor(window,1); minor(opening); minor(budget); minor(adjustment);
  unique(history);
  check(history.length>window,"NO_BACKTEST");
  const nets=history.map((row,i)=>{
    scoped(ctx,row,currency);
    token(row.source);
    check(period(row.month)===period(scenario.target)+i-history.length,"NONCONTIGUOUS_MONTHS");
    return amount(minor(row.received,0),-minor(row.paid,0));
  });
  const mean=i=>Math.round(amount(...nets.slice(i-window,i))/window);
  const errors=nets.slice(window).map((net,i)=>amount(net,-mean(window+i)));
  const projected=amount(mean(nets.length),adjustment);
  return {tenant:scenario.tenant,id:scenario.id,revision,currency,target:scenario.target,window,
    history_sha256:hash(history),source:history.map(r=>r.source),scenario_sha256:hash(scenario),
    projected,closing:amount(opening,projected),budget,variance:amount(projected,-budget),
    backtest:{errors,meanAbsoluteError:amount(...errors.map(Math.abs))/errors.length}};
}

function reconcile(ctx,x) {
  const {bank,book,currency}=x;
  const index=rows=>{
    unique(rows);
    const out=new Map();
    for (const row of rows) {
      scoped(ctx,row,currency);
      const key=JSON.stringify([token(row.reference),minor(row.amount)]);
      if(!out.has(key)) out.set(key,[]);
      out.get(key).push(row.id);
    }
    return out;
  };
  const cash=index(bank),ledger=index(book),matched=[],ambiguous=[],bankOnly=[],bookOnly=[];
  for(const key of new Set([...cash.keys(),...ledger.keys()])) {
    const left=cash.get(key)??[],right=ledger.get(key)??[];
    if(!right.length) bankOnly.push(...left);
    else if(!left.length) bookOnly.push(...right);
    else if(left.length===1&&right.length===1) matched.push({bank:left[0],book:right[0]});
    else ambiguous.push({bank:left,book:right});
  }
  const difference=amount(...bank.map(r=>r.amount),...book.map(r=>-r.amount));
  return {matched,bankOnly,bookOnly,ambiguous,difference};
}

function balance(lines) {
  const compact=lines.filter(([,v])=>v!==0);
  check(compact.length>=2 && amount(...compact.map(([,v])=>v))===0,"UNBALANCED");
  return compact.map(([account,v])=>({account,debit:Math.max(0,v),credit:Math.max(0,-v)}));
}
function assetEvent(x,last) {
  const asset=token(x.asset), month=period(x.month);
  if(x.kind==="add") {
    check(!last,"ASSET_EXISTS");
    const cost=minor(x.cost,1),salvage=minor(x.salvage,0),life=minor(x.life,1);
    check(salvage<cost && life<=1200 && cost-salvage>=life,"ASSET_BASIS");
    return {asset,cost,salvage,life,month,used:0,accumulated:0,value:cost,disposed:false,
      posting:balance([["asset",cost],["cash",-cost]])};
  }
  check(last && !last.disposed && month>=last.month,"INACTIVE_ASSET");
  if(x.kind==="depreciate") {
    const used=last.used+1;
    check(month===last.month+1 && used<=last.life,"BAD_INTERVAL");
    const accumulated=Number(BigInt(last.cost-last.salvage)*BigInt(used)/BigInt(last.life));
    const delta=accumulated-last.accumulated;
    return {...last,month,used,accumulated,value:last.cost-accumulated,
      posting:balance([["depreciation",delta],["accumulated",-delta]])};
  }
  check(x.kind==="dispose","UNKNOWN_OPERATION");
  const proceeds=minor(x.proceeds,0);
  return {...last,month,disposed:true,value:0,
    posting:balance([["cash",proceeds],["accumulated",last.accumulated],["asset",-last.cost],
      ["loss_or_gain",last.value-proceeds]])};
}

// Supply a pg.Pool using a non-superuser without BYPASSRLS. Install install.sql once.
export function openRegister(pool) {
  async function transact(ctx,run) {
    const db=await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT set_config('hrb.financial_tenant',$1,true)",[ctx.tenant]);
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,12))",["hrb-finance:"+ctx.tenant]);
      const result=await run(db);
      await db.query("COMMIT");
      return result;
    } catch(error) {await db.query("ROLLBACK");throw error;}
    finally {db.release();}
  }
  async function get(db,ctx,id) {
    const {rows}=await db.query("SELECT doc FROM hrb_finance.local_register WHERE tenant=$1 AND id=$2",[ctx.tenant,token(id)]);
    return rows[0]?.doc??null;
  }
  async function update(db,ctx,id,doc) {
    const {rowCount}=await db.query("UPDATE hrb_finance.local_register SET doc=$3 WHERE tenant=$1 AND id=$2",[ctx.tenant,id,doc]);
    check(rowCount===1,"STALE_UPDATE");
  }
  async function latest(db,ctx,asset) {
    const {rows}=await db.query("SELECT doc FROM hrb_finance.local_register WHERE tenant=$1 AND doc->'result'->>'asset'=$2 AND doc->>'status'='APPROVED' ORDER BY (doc->>'sequence')::int DESC LIMIT 1",[ctx.tenant,asset]);
    return rows[0]?.doc??null;
  }
  async function submit(ctx,data) {
    permit(ctx,"prepare");
    const request=JSON.parse(JSON.stringify(data));
    scoped(ctx,request,request.currency);
    const {kind,id,currency}=request;
    token(id); token(request.source);
    const digest=hash([ctx.user,request]);
    return transact(ctx,async db=>{
      const prior=await get(db,ctx,id);
      if(prior) {
        check(prior.digest===digest,"IDEMPOTENCY_CONFLICT");
        return prior;
      }
      let result,previous;
      if(kind==="match") result=reconcile(ctx,request);
      else if(kind==="reverse") {
        const target=await get(db,ctx,request.target);
        check(target?.status==="APPROVED" && target.request.kind==="match" &&
          target.request.currency===currency,"NO_APPROVED_MATCH");
        result={reversed:target.request.id,unmatched:target.result.matched};
      } else {
        const key=token(request.asset);
        previous=await latest(db,ctx,key);
        check(!previous || previous.request.currency===currency,"MIXED_CURRENCIES");
        result=assetEvent(request,previous?.result);
      }
      const draft={request,result,previous:previous?.digest??null,author:ctx.user,status:"PENDING",digest,
        external_cost_sar:0};
      await db.query("INSERT INTO hrb_finance.local_register(tenant,id,doc) VALUES($1,$2,$3)",[ctx.tenant,id,draft]);
      return draft;
    });
  }
  async function approve(ctx,id,digest) {
    permit(ctx,"approve");
    return transact(ctx,async db=>{
      const doc=await get(db,ctx,id);
      check(doc && doc.digest===digest && doc.author!==ctx.user,"NO_INDEPENDENT_REVIEW");
      check(hash([doc.author,doc.request])===digest,"SOURCE_CHANGED");
      if(doc.status==="APPROVED") return doc;
      check(doc.status==="PENDING","INVALID_STATE");
      const {request,result}=doc;
      if(request.kind==="reverse") {
        const target=await get(db,ctx,request.target);
        check(target.status==="APPROVED","ALREADY_REVERSED");
        target.status="REVERSED";
        target.reversed_by=id;
        await update(db,ctx,request.target,target);
      } else if(request.kind==="match") {
        check(result.matched.length>0,"NO_EXACT_MATCH");
        const {rows:used}=await db.query("SELECT doc FROM hrb_finance.local_register WHERE tenant=$1 AND doc->'request'->>'kind'='match' AND doc->>'status'='APPROVED'",[ctx.tenant]);
        const pairs=used.flatMap(row=>row.doc.result.matched);
        check(!result.matched.some(m=>pairs.some(p=>m.bank===p.bank||m.book===p.book)),"ALREADY_MATCHED");
      } else {
        const last=await latest(db,ctx,request.asset);
        check((last?.digest??null)===doc.previous,"STALE_ASSET");
        doc.sequence=(last?.sequence??0)+1;
      }
      doc.status="APPROVED";
      doc.reviewer=ctx.user;
      doc.receipt_sha256=hash([doc.digest,doc.result,doc.previous,doc.reviewer,doc.status]);
      await update(db,ctx,id,doc);
      return doc;
    });
  }
  return {submit,approve,async read(ctx,id){
    permit(ctx,"read");
    return transact(ctx,db=>get(db,ctx,id));
  }};
}
