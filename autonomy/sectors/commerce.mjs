// All money is in integer minor units. Local drafts make no financial postings.
import { check, day, digest, integer, rows, sha, text, uint } from './primitives.mjs'
import { SERVICES } from '../../shared/office-services.mjs'
import { RULES, evaluateReadiness, calculateOfficeQuote } from '../../shared/office-readiness.mjs'
import { residentInvestmentReadiness } from '../../shared/resident-investment-readiness.mjs'

export function advanceLedger(x) {
  const accounts={
    income:['cash','revenue'],expense:['expense','cash'],debt:['receivable','creditSale'],
    cash_advance:['receivable','cash'],collection:['cash','receivable'],
    input_tax:['inputTax','cash'],asset:['fixedAsset','cash'],depreciation:['depreciationExpense','accumulatedDepreciation']
  }
  const balances=new Map(), parties=new Map()
  const journal=rows(x.entries).map(r=>{
    check(Object.hasOwn(accounts,r.kind) && r.currency==='SAR','INVALID_ENTRY')
    const [debit,credit]=accounts[r.kind], amount=uint(r.amount,1)
    for (const [account,sign] of [[debit,1],[credit,-1]]) {
      balances.set(account,integer((balances.get(account)??0)+sign*amount))
      if (account==='receivable') {
        const party=text(r.party)
        parties.set(party,integer((parties.get(party)??0)+sign*amount))
      }
    }
    return {document:r.id,debit,credit,amount}
  })
  check([...balances.values()].reduce((a,b)=>integer(a+b),0)===0,'UNBALANCED')
  check([...parties.values()].every(n=>n>=0),'UNALLOCATED_COLLECTION')
  const cash=balances.get('cash')??0, receivable=balances.get('receivable')??0
  return {currency:'SAR',scale:100,cash,receivable,cashPlusReceivables:integer(cash+receivable),
    byParty:Object.fromEntries(parties),balances:Object.fromEntries(balances),journal,posted:false}
}
export function prepareOffice(x) {
  const service=SERVICES.find(s=>s.id===x.serviceId)
  check(service,'UNKNOWN_SERVICE')
  const rule=RULES.find(r=>r.id===service.id)
  const quote=calculateOfficeQuote(x.quote,x.asOf)
  const readiness=evaluateReadiness(service.id,'prepare',x.facts,x.applicability)
  return {serviceId:service.id,source:service.source,reviewedOn:service.reviewedOn,attachments:service.docs,
    requirements:rule?.gates.map(g=>g.label)??[],ready:readiness.status,missing:readiness.missing.map(g=>g.id),
    blocked:readiness.blocked.map(g=>g.id),resident:residentInvestmentReadiness(x.reviewed??[]),
    quote,quoteSource:x.quote?.sourceNote??null,validUntil:x.quote?.validUntil??null,submitted:false,
    catalogue:{services:SERVICES.length,rules:RULES.length}}
}
export function shipmentProof(x) {
  const s=x.shipment, t=x.trip
  check(text(s.tripId)===t.id && text(t.vehicle)===x.vehicle && text(t.driver)===x.driver,'BROKEN_ASSIGNMENT')
  const matches=rows(x.receipts).filter(r=>r.shipmentId===s.id && r.tripId===t.id)
  check(matches.length===1,'AMBIGUOUS_DELIVERY')
  const r=matches[0]
  check(uint(s.pieces,1)===r.pieces && r.source==='COUNTED','QUANTITY_NOT_PROVED')
  return {shipment:text(s.id),trip:t.id,receipt:r.id,receiver:text(r.receiver),evidence:digest(r.sha256),pieces:r.pieces}
}
export function routePlan(x) {
  const options=rows(x.routes).filter(r=>uint(r.capacity)>=uint(x.load,1)).map(r=>{
    const delay=Math.max(0,uint(r.travelMinutes)-uint(x.availableMinutes))
    const cost=integer(uint(r.km,1)*uint(r.rate)+uint(r.toll)+delay*uint(x.lateRate))
    return {id:r.id,delay,cost}
  }).filter(r=>r.delay<=uint(x.maxDelay)).sort((a,b)=>a.cost-b.cost || a.id.localeCompare(b.id))
  return {selected:options[0]??null,options,assigned:false}
}
export function vehicleCheck(x) {
  const reasons=[]
  if(x.status!=='ACTIVE') reasons.push('NOT_ACTIVE')
  if(uint(x.odometer)>=uint(x.serviceAt)) reasons.push('MAINTENANCE')
  if(uint(x.fuel)<uint(x.requiredFuel)) reasons.push('FUEL')
  if(uint(x.capacity)<uint(x.load)) reasons.push('OVERLOAD')
  return {vehicle:text(x.vehicle),ready:!reasons.length,reasons}
}
function move(x) {
  return rows(x.moves).reduce((qty,row)=>{
    check(row.sku===text(x.sku) && row.store===text(x.store) && ['IN','OUT'].includes(row.direction),'MOVEMENT_MISMATCH')
    const next=integer(qty+uint(row.qty,1)*(row.direction==='IN'?1:-1))
    check(next>=0,'NEGATIVE_STOCK')
    return next
  },uint(x.opening))
}
export function partMovement(x) {
  const part=rows(x.catalogue,'sku').find(p=>p.sku===x.sku)
  check(part && x.moves.every(m=>m.direction!=='IN' || part.supplier===text(m.supplier)),'SUPPLIER_MISMATCH')
  return {sku:x.sku,part:text(part.part),alternates:part.alternates.map(text),available:move(x),documents:x.moves.map(m=>m.id)}
}
export function stockIntegrity(x) {
  const expected=move(x),adjustment=uint(x.count)-expected
  return {expected,adjustment,variance:adjustment===0?'MATCH':adjustment>0?'SURPLUS':'SHORTAGE',posted:false}
}
function rankOffers(x) {
  const at=day(x.asOf),qty=uint(x.qty,1)
  const offers=rows(x.offers,'supplier',3)
  rows(offers)
  return offers.map(o=>{
    check(o.sku===text(x.sku) && o.unit===text(x.unit) && o.currency===text(x.currency),'NONCOMPARABLE')
    check(day(o.issued)<=at && at<=day(o.expires) && o.approved===true,'UNVERIFIED_OFFER')
    return {supplier:o.supplier,document:o.id,source:text(o.source),date:o.issued,lead:uint(o.lead),
      total:integer(qty*uint(o.price,1)+uint(o.freight))}
  }).sort((a,b)=>a.total-b.total || a.lead-b.lead || a.supplier.localeCompare(b.supplier))
}
export function procurement(x) {
  const offers=rankOffers(x)
  return {offers,preferred:offers.find(o=>o.lead<=uint(x.maxLead))??null,orderPlaced:false}
}
export function priceStudy(x) {
  const offers=rankOffers(x),n=offers.length
  const median=(offers[Math.floor((n-1)/2)].total+offers[Math.floor(n/2)].total)/2
  return {offers,median,saving:uint(x.baseline)-offers[0].total,currency:x.currency}
}
export function freshness(x) {
  let available=0
  const lots=rows(x.lots).map(r=>{
    const days=day(r.expiry)-day(x.asOf)
    const net=uint(uint(r.qty)-uint(r.damaged))
    const status=days<=0?'EXPIRED':integer(r.temperature)>integer(x.maxTemperature)?'QUARANTINE':days<=uint(x.warningDays)?'EXPIRING':'OK'
    if(status==='EXPIRING'||status==='OK') available=integer(available+net)
    return {id:r.id,status,days,damaged:r.damaged}
  })
  return {barcode:text(x.barcode),lots,available,reorder:Math.max(0,uint(x.target)-available)}
}
export function inventoryTransfer(x) {
  const qty=uint(x.qty,1), from=uint(x.fromQty), to=uint(x.toQty)
  check(x.from!==x.to && x.unit===x.receipt.unit && x.sku===x.receipt.sku && text(x.supplier)===x.receipt.supplier,'UNMATCHED_RECEIPT')
  const movement={id:text(x.id),document:text(x.receipt.id),source:text(x.from),destination:text(x.to),qty,sku:text(x.sku),unit:text(x.unit)}
  const hash=sha(movement)
  const old=rows(x.history,'id',0).find(m=>m.id===x.id)
  if(old) {
    check(old.hash===hash,'CONFLICT')
    return {from,to,applied:false,hash}
  }
  check(qty<=from && qty<=uint(x.receipt.quantity),'NEGATIVE_STOCK')
  return {from:from-qty,to:integer(to+qty),applied:true,hash,movement}
}
export function payroll(x) {
  const journal=rows(x.people).map(p=>{
    const base=integer(uint(p.hours)*uint(p.hourly)),gross=integer(base+uint(p.allowance))
    const net=uint(gross-uint(p.deductions))
    return {employee:p.id,base,gross,deductions:p.deductions,net,
      id:sha([x.tenantId,text(x.period),p.id]),debit:{wages:gross},credit:{payable:net,withheld:p.deductions}}
  })
  check(Array.isArray(x.previous) && !journal.some(r=>x.previous.includes(r.id)),'DUPLICATE_PAYROLL')
  return {journal,payable:journal.reduce((a,b)=>integer(a+b.net),0),posted:false}
}
