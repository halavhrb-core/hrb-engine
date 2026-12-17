import { check, day, digest, integer, rows, sha, text, uint } from './primitives.mjs'

export function recipeCost(x) {
  const count=uint(x.goodUnits,1)
  const materials=rows(x.recipe,'sku').map(m=>{
    check(uint(m.issued)<=uint(m.stock),'NEGATIVE_STOCK')
    return {sku:m.sku,remaining:m.stock-m.issued,variance:integer(m.issued-uint(m.unitQty)*count),
      cost:integer(m.issued*uint(m.rate))}
  })
  const cost=materials.reduce((s,m)=>integer(s+m.cost),uint(x.overhead))
  return {batch:text(x.batch),materials,cost,unitCost:cost/count,finishedQty:integer(uint(x.finishedQty)+count)}
}
export function batchBalance(x) {
  const total=integer(uint(x.good)+uint(x.rejects)+uint(x.waste))
  check(total===uint(x.input,1),'BATCH_IMBALANCE')
  check(x.allowRelease===true && text(x.approval) && (!x.rejects||text(x.disposition)),'QUALITY_HOLD')
  check(uint(x.returned)<=x.good,'INVALID_RETURN')
  return {batch:text(x.batch),unit:text(x.unit),available:x.good-x.returned,quarantined:x.returned+x.rejects,waste:x.waste}
}
export function distribution(x) {
  let sold=0,gross=0,collected=0,returns=0
  for (const r of rows(x.outlets)) {
    sold=integer(sold+uint(r.sold))
    returns=integer(returns+uint(r.returned))
    const value=integer(r.sold*uint(r.price))
    check(uint(r.collected)<=value,'OVER_COLLECTION')
    gross=integer(gross+value)
    collected=integer(collected+r.collected)
  }
  const onHand=uint(uint(x.loaded)-sold-returns)
  return {agent:text(x.agent),sold,returns,onHand,gross,collected,outstanding:gross-collected,variance:uint(x.counted)-onHand}
}
export function farmJourney(x) {
  const {field,cycle,inputs,harvest}=x,tenantId=text(x.tenantId)
  for (const r of [field,cycle,...inputs,harvest]) check(r.tenantId===tenantId,'TENANT_MISMATCH')
  check(field.active===true && text(field.id)===cycle.fieldId && text(cycle.id)===harvest.cycleId,'CYCLE_LINK')
  const sow=day(cycle.planted),cut=day(harvest.date)
  check(sow<=cut && cut<=day(x.asOf) && ['COUNTED','CALIBRATED_SCALE'].includes(harvest.source),'HARVEST_UNPROVED')
  if (harvest.source==='CALIBRATED_SCALE') {
    check(text(harvest.calibration) && uint(harvest.gross)-uint(harvest.tare)===harvest.quantity,'BAD_SCALE')
  }
  rows([field,cycle,...inputs,harvest])
  const cost=rows(inputs).reduce((sum,r)=>{
    check(r.cycleId===cycle.id && day(r.date)>=sow && day(r.date)<=cut,'INPUT_LINK')
    return integer(sum+uint(r.qty,1)*uint(r.unitCost))
  },0)
  const quantity=uint(harvest.quantity,1)
  const trace=[field.id,cycle.id,...inputs.map(r=>r.id),harvest.id]
  return {crop:text(cycle.crop),cost,quantity,unit:text(harvest.unit),unitCost:cost/quantity,
    ageDays:cut-sow,trace,evidence:sha({tenantId,field,cycle,inputs,harvest}),movement:{document:harvest.id,quantity}}
}
export function cropWindow(x) {
  const window=rows(x.calendar,'crop').find(r=>r.crop===text(x.crop))
  check(window && uint(window.first)<=uint(window.last),'MISSING_CROP_WINDOW')
  const ageDays=uint(day(x.asOf)-day(x.planted))
  return {source:text(window.reference),ageDays,opensIn:Math.max(0,window.first-ageDays),
    status:ageDays<window.first?'BEFORE':ageDays>window.last?'AFTER':'IN_WINDOW'}
}
export function waterEnergy(x) {
  const sorted=rows(x.periods,'id',0).slice().sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id))
  const overlaps=[]
  for (let i=0;i<sorted.length;i++) {
    const a=sorted[i]
    check(uint(a.start)<uint(a.end) && a.end<=1440,'INVALID_PERIOD')
    for(let j=i+1;j<sorted.length && sorted[j].start<a.end;j++) overlaps.push([a.id,sorted[j].id])
  }
  const water=uint(uint(x.after.liters)-uint(x.before.liters))
  const energy=uint(uint(x.after.wh)-uint(x.before.wh))
  check(text(x.before.pump)===x.after.pump && text(x.before.well)===x.after.well &&
    uint(x.before.time)<uint(x.after.time),'READING_MISMATCH')
  return {pump:x.after.pump,well:x.after.well,overlaps,water,energy,alert:energy>uint(x.maxWh)||overlaps.length>0}
}
export function maintenanceOrder(x) {
  const errors=rows(x.history).map(r=>Math.abs(uint(r.actual)-uint(r.predicted)))
  const mae=errors.reduce((s,n)=>integer(s+n),0)/errors.length
  const due=integer(uint(x.lastService)+uint(x.interval,1))
  const dueIn=due-uint(x.reading)
  const triggered=dueIn<=0||integer(x.sensor)>integer(x.limit)
  return {mae,dueIn,samples:errors.length,workOrder:triggered?
    {id:sha([x.tenantId,text(x.asset),due]),state:x.completionRef?'COMPLETION_RECORDED':'OPEN',reference:x.completionRef??null}:null}
}
export function archiveEvidence(x) {
  const event=x.event, channel=rows(x.channels).find(r=>r.id===event.channel)
  check(channel && text(channel.device)===event.device && text(event.id)===x.alert.event,'CHANNEL_NOT_FOUND')
  const clips=rows(x.archive).filter(c=>c.channel===channel.id && uint(c.start)<=uint(event.time) && event.time<uint(c.end))
  check(clips.length===1 && uint(x.frame.time)<=uint(x.asOf) && x.asOf-x.frame.time<=uint(x.maxAge) &&
    x.frame.channel===event.channel,'NO_UNIQUE_FRESH_CLIP')
  const clip=clips[0]
  check(sha(text(clip.contents))===digest(clip.hash) && sha(text(x.frame.contents))===digest(x.frame.hash),'MISMATCH')
  return {clipId:clip.id,channel:channel.id,alertId:text(x.alert.id),clipDigest:clip.hash,frameDigest:x.frame.hash,
    frameTime:x.frame.time,liveStreamVerified:false}
}

// Rectified 8-bit luminance rasters. The caller supplies registration, masks and
// completed-state reference. Similarity is not a certificate of completed quantity.
export function constructionSurvey(x) {
  const {bim,boq,certificate,photo,baseline,reference}=x
  check(text(bim.project)===boq.project && text(boq.contract)===certificate.contract &&
    text(bim.registration)===photo.registration,'BROKEN_BUILDING_LINK')
  const width=uint(bim.width,1),height=uint(bim.height,1),size=integer(width*height)
  check(size<=1000000,'IMAGE_TOO_LARGE')
  for (const raster of [photo,baseline,reference]) {
    check(raster.registration===bim.registration && raster.pixels.length===size &&
      raster.pixels.every(p=>uint(p)<=255) && digest(raster.sha256)===sha(raster.pixels),'INVALID_RASTER')
  }
  const used=new Set(),lines=rows(boq.lines),plan=rows(bim.elements)
  check(plan.length===lines.length && plan.length<=size,'UNMATCHED_BOQ')
  let weighted=0,total=0
  const zones=plan.map(el=>{
    const line=lines.find(r=>r.id===el.id)
    check(line && uint(el.x)+uint(el.width,1)<=width && uint(el.y)+uint(el.height,1)<=height,'UNMAPPED_ZONE')
    let visible=0,score=0
    for(let y=el.y;y<el.y+el.height;y++) for(let col=el.x;col<el.x+el.width;col++) {
      const i=y*width+col
      check(!used.has(i),'OVERLAPPING_ZONES')
      used.add(i)
      const delta=reference.pixels[i]-baseline.pixels[i]
      if(Math.abs(delta)<uint(x.minContrast,1)) continue
      visible++
      score+=Math.max(0,Math.min(1,(photo.pixels[i]-baseline.pixels[i])/delta))
    }
    const confidence=visible/(el.width*el.height)
    check(visible>0,'INSUFFICIENT_CONTRAST')
    const progress=score/visible, amount=integer(uint(line.qty,1)*uint(line.unitCost,1))
    const claimed=uint(line.claimed)/line.qty
    check(claimed<=1,'OVER_CLAIM')
    total=integer(total+amount)
    weighted+=amount*progress
    return {element:el.id,zone:text(el.zone),confidence,progress,claimed,review:claimed>progress||confidence<1}
  })
  return {project:bim.project,contract:boq.contract,certificate:text(certificate.id),zones,coverage:used.size/size,
    estimatedProgress:weighted/total,review:zones.some(z=>z.review),photo:photo.sha256,
    provenance:sha([bim,boq,certificate,photo.sha256,baseline.sha256,reference.sha256]),certified:false,paymentAuthorized:false}
}
