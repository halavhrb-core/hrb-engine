import {execFileSync} from 'node:child_process'
import {createHash, createHmac, timingSafeEqual} from 'node:crypto'

const requireThat = (ok, code) => { if (!ok) throw new Error(code) }
const validId = id => typeof id==='string' && /^[A-Za-z0-9_.-]{1,100}$/.test(id)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const normalized = text => text.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'')
  .replace(/[٠-٩]/g, c => String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0)-1776))
  .replace(/٫/g,'.').trim()

function halalas(raw) {
  requireThat(/^\d{1,11}(?:\.\d{1,2})?$/.test(raw),'INVALID_AMOUNT')
  const [whole, fraction=''] = raw.split('.')
  return Number(whole)*100 + Number(fraction.padEnd(2,'0'))
}

const patterns = {
  supplier:/^(?:Supplier ID|معرف المورد)\s*[:：]\s*(.+)$/i,
  number:/^(?:Invoice No\.?|Invoice Number|رقم الفاتورة)\s*[:：]\s*(.+)$/i,
  date:/^(?:Invoice Date|تاريخ الفاتورة)\s*[:：]\s*(.+)$/i,
  currency:/^(?:Currency|العملة)\s*[:：]\s*(.+)$/i,
  net:/^(?:Subtotal|Net|الصافي)\s*[:：]\s*(.+)$/i,
  tax:/^(?:VAT|Tax|الضريبة)\s*[:：]\s*(.+)$/i,
  total:/^(?:Total|الإجمالي)\s*[:：]\s*(.+)$/i,
}

export function extractPDF(bytes) {
  requireThat(Buffer.isBuffer(bytes) && bytes.length<=8*1024*1024 &&
    bytes.subarray(0,5).toString()==='%PDF-','INVALID_PDF')
  const local = (tool,args) => execFileSync('/usr/bin/'+tool,args,{
    input:bytes,encoding:'utf8',timeout:5000,maxBuffer:2*1024*1024,
    env:{LC_ALL:'C'},stdio:['pipe','pipe','pipe']
  })
  let info, content
  try { info=local('pdfinfo',['-']) } catch { throw new Error('UNREADABLE_PDF') }
  const pages=Number(/^Pages:\s+(\d+)\s*$/m.exec(info)?.[1])
  requireThat(pages>0 && pages<=50 && /^Encrypted:\s+no\s*$/mi.test(info),'UNSUPPORTED_PDF')
  try { content=local('pdftotext',['-layout','-enc','UTF-8','-','-']) } catch { throw new Error('EXTRACTION_FAILED') }
  const parts=content.split('\f')
  if (parts.at(-1)==='') parts.pop()
  requireThat(parts.length===pages && parts.every(s=>s.trim()),'TEXT_LAYER_REQUIRED')
  const fields={}
  for (const [i,page] of parts.entries()) {
    for (const [line,raw] of page.split('\n').entries()) {
      for (const [name,re] of Object.entries(patterns)) {
        const match=normalized(raw).match(re)
        if (!match) continue
        const value=match[1].trim()
        requireThat(!fields[name] || fields[name].value===value, 'CONFLICTING_FIELD_'+name)
        fields[name] ??= {value,origins:[]}
        fields[name].origins.push({page:i+1,line:line+1,lineSha256:sha(raw)})
      }
    }
  }
  for (const key of Object.keys(patterns)) requireThat(fields[key], 'MISSING_FIELD_'+key)
  const values=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))
  requireThat(validId(values.number)&&validId(values.supplier)&&values.currency==='SAR','UNSUPPORTED_ID_OR_CURRENCY')
  const when=new Date(values.date+'T00:00:00Z')
  requireThat(/^\d{4}-\d{2}-\d{2}$/.test(values.date)&&Number.isFinite(+when)
    && when.toISOString().slice(0,10)===values.date,'INVALID_DATE')
  const [net,tax,total]=[values.net,values.tax,values.total].map(halalas)
  requireThat(net>0 && total===net+tax,'UNBALANCED_TOTAL')
  return {pages,digest:sha(bytes),fields,net,tax,total,confidence:'EXACT_LABEL_AND_RECONCILED_TOTAL',
    reviewed:false,posted:false}
}

// Supply trusted server session attributes and key resolver separately from input.
export function handlers(pool,{tenantId:tenant,actor,permissions,getKey}) {
  requireThat(validId(tenant)&&validId(actor)&&Array.isArray(permissions),'NO_SESSION')
  const allowed=new Set(permissions)
  async function transaction(permission,work) {
    requireThat(allowed.has(permission),'FORBIDDEN')
    const db=await pool.connect()
    try {
      await db.query('BEGIN')
      await db.query("SELECT set_config('hrb.local_tenant',$1,true)",[tenant])
      const result=await work(db)
      await db.query('COMMIT')
      return result
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally { db.release() }
  }
  function capture(sourceId,bytes) {
    if (Buffer.isBuffer(bytes)&&bytes.length<=8388608) bytes=Buffer.from(bytes)
    return transaction('invoice.capture',async db=>{
      requireThat(validId(sourceId)&&Buffer.isBuffer(bytes)&&bytes.length<=8388608,'INVALID_SOURCE')
      const {rows:[source]}=await db.query('SELECT sha256,supplier FROM hrb_documents.source WHERE tenant=$1 AND source_id=$2 AND active FOR SHARE',[tenant,sourceId])
      requireThat(source&&source.sha256===sha(bytes),'UNVERIFIED_SOURCE')
      const proof=extractPDF(bytes), {supplier,number}=proof.fields
      requireThat(supplier.value===source.supplier,'SUPPLIER_MISMATCH')
      const insert=await db.query('INSERT INTO hrb_documents.invoice (tenant,source_id,digest,supplier,number,evidence,captured_by) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
        [tenant,sourceId,proof.digest,supplier.value,number.value,proof,actor])
      const {rows:[row]}=await db.query('SELECT status,source_id FROM hrb_documents.invoice WHERE tenant=$1 AND digest=$2',[tenant,proof.digest])
      requireThat(row,'INVOICE_NUMBER_CONFLICT')
      return {...proof,sourceId:row.source_id,replayed:!insert.rowCount,status:row.status,reviewed:row.status!=='PENDING'}
    })
  }
  function review(digest,decision) {
    return transaction('invoice.review',async db=>{
      requireThat(['ACCEPT','REJECT'].includes(decision),'INVALID_DECISION')
      const {rows:[row]}=await db.query(`SELECT i.* FROM hrb_documents.invoice i JOIN hrb_documents.source s
        ON s.tenant=i.tenant AND s.source_id=i.source_id AND s.sha256=i.digest AND s.supplier=i.supplier
        WHERE i.tenant=$1 AND i.digest=$2 AND s.active FOR UPDATE OF i FOR SHARE OF s`,[tenant,digest])
      requireThat(row && row.captured_by!==actor,'REVIEW_DENIED')
      const status=decision==='ACCEPT'?'PROPOSED':'REJECTED'
      if(row.status!=='PENDING') {
        requireThat(row.status===status && row.reviewed_by===actor,'ALREADY_REVIEWED')
        return {status,proposal:row.proposal,replayed:true}
      }
      const {net,tax,total}=row.evidence
      requireThat(net+tax===total && row.evidence.digest===digest, 'INVALID_EVIDENCE')
      const proposal=decision==='REJECT'?null:{currency:'SAR',unit:'halala',posted:false,
        debit:[{account:'purchases',amount:net},{account:'tax_pending_classification',amount:tax}],
        credit:[{account:'supplier_payable',amount:total}],source:digest}
      await db.query(`UPDATE hrb_documents.invoice SET reviewed_by=$3,reviewed_at=now(),status=$4,
        proposal=$5 WHERE tenant=$1 AND digest=$2`,[tenant,digest,actor,status,proposal])
      return {status,proposal,replayed:false}
    })
  }
  function telemetry(bytes,mac) {
    if (Buffer.isBuffer(bytes)&&bytes.length<=4096) bytes=Buffer.from(bytes)
    return transaction('fleet.telemetry',async db=>{
      requireThat(Buffer.isBuffer(bytes)&&bytes.length<=4096 && typeof mac==='string'&&/^[a-f0-9]{64}$/.test(mac),'INVALID_FRAME')
      const m=JSON.parse(bytes.toString('utf8'))
      requireThat(m.tenant===tenant && [m.event,m.device,m.trip,m.vehicle].every(validId),'FRAME_SCOPE')
      const {rows:[binding]}=await db.query(`SELECT key_id,speed_limit,valid_from,valid_until,now() AS seen
        FROM hrb_documents.assignment WHERE tenant=$1 AND device=$2 AND trip=$3 AND vehicle=$4 AND active FOR SHARE`,
        [tenant,m.device,m.trip,m.vehicle])
      requireThat(binding,'NO_ACTIVE_TRIP')
      const key=await getKey(tenant,binding.key_id)
      requireThat(Buffer.isBuffer(key)&&key.length>=32 && timingSafeEqual(createHmac('sha256',key).update(bytes).digest(),Buffer.from(mac,'hex')),'BAD_SIGNATURE')
      const at=Date.parse(m.at)
      requireThat(Number.isFinite(at)&&new Date(at).toISOString()===m.at&&at>=+binding.valid_from&&at<+binding.valid_until&&
        at<=+binding.seen+5000&&at>=+binding.seen-300000,'STALE_LOCATION')
      requireThat(Number.isFinite(m.lat)&&Math.abs(m.lat)<=90 && Number.isFinite(m.lon)&&Math.abs(m.lon)<=180 &&
        Number.isFinite(m.speed)&&m.speed>=0&&m.speed<=400,'INVALID_LOCATION')
      const digest=sha(bytes)
      const receipt={tenant,device:m.device,vehicle:m.vehicle,trip:m.trip,event:m.event,location:{lat:m.lat,lon:m.lon,at:m.at},
        speedKmh:m.speed,limitKmh:binding.speed_limit,digest,verifiedBy:actor,observedAt:binding.seen.toISOString(),keyId:binding.key_id,
        alert:m.speed>binding.speed_limit?{type:'SPEED_LIMIT_EXCEEDED',source:digest,externalNotification:false}:null}
      const result=await db.query('INSERT INTO hrb_documents.telemetry VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[tenant,m.device,m.trip,m.event,digest,receipt])
      if (result.rowCount) return {...receipt,replayed:false}
      const {rows:[saved]}=await db.query('SELECT digest,receipt FROM hrb_documents.telemetry WHERE tenant=$1 AND device=$2 AND event_id=$3',[tenant,m.device,m.event])
      requireThat(saved?.digest===digest,'EVENT_CONFLICT')
      return {...saved.receipt,replayed:true}
    })
  }
  return {capture,review,telemetry}
}
