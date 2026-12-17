import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,createHmac,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {handlers,extractPDF} from './index.mjs'

// Small real PDFs with byte-correct page trees, streams and xrefs, no external assets.
function invoice(first=[],second=[]) {
  const pages=[['Supplier ID: STORE-7','Invoice No: INV-700','Invoice Date: 2026-12-16',...first],
    ['Currency: SAR','Subtotal: 100.00','VAT: 15.00','Total: 115.00',...second]]
  const obj=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [4 0 R 6 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  for (const page of pages) {
    const stream='BT /F1 12 Tf 60 720 Td 18 TL '+page.map(s=>'('+s+') Tj T*').join(' ')+' ET\n'
    obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(obj.length+2)+' 0 R >>')
    obj.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream')
  }
  let pdf='%PDF-1.4\n',xref='xref\n0 '+(obj.length+1)+'\n0000000000 65535 f \n'
  for(const [i,o] of obj.entries()) {
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf+=String(i+1)+' 0 obj\n'+o+'\nendobj\n'
  }
  return Buffer.from(pdf+xref+'trailer\n<< /Root 1 0 R /Size '+(obj.length+1)+' >>\nstartxref\n'+pdf.length+'\n%%EOF\n')
}
const sha=x=>createHash('sha256').update(x).digest('hex')
const pdf=invoice()
test('15 exact fields and two-page references from a genuine PDF',()=>{
  const x=extractPDF(pdf)
  assert.equal(x.pages,2)
  assert.equal(x.fields.number.origins[0].page,1)
  assert.equal(x.fields.tax.origins[0].page,2)
  assert.equal(x.total,11500)
  assert.equal(x.digest,sha(pdf))
  assert.equal(x.reviewed,false)
})
test('15 rejects ambiguous, malformed and inconsistent documents',()=>{
  assert.throws(()=>extractPDF(invoice(['Total: 99.00'])),/CONFLICTING_FIELD/)
  assert.throws(()=>extractPDF(Buffer.from('wrong')),/INVALID_PDF/)
  assert.throws(()=>extractPDF(Buffer.from(pdf.toString().replace('115.00','114.00'))),/UNBALANCED_TOTAL/)
})
const url=new URL(process.env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.pathname,'/hrb_documents_test')
assert.equal(url.search,'')
const owner=new pg.Pool({connectionString:url.href})
const key=randomBytes(32)
let pool
const tenant='lab-a'
function actor(id,permissions,tenantId=tenant) {
  return handlers(pool,{tenantId,actor:id,permissions,getKey:async(t,k)=>{
    assert.equal(t,tenant)
    assert.equal(k,'key-7')
    return key
  }})
}
const modified=invoice(['copy variant'])
const rejected=Buffer.from(pdf.toString().replace('INV-700','INV-701'))
test.before(async()=>{
  const ddl=readFileSync(new URL('./install.sql',import.meta.url),'utf8')
  await owner.query(ddl)
  await owner.query(ddl)
  await owner.query("CREATE ROLE hrb_docs_lab; GRANT USAGE ON SCHEMA hrb_documents TO hrb_docs_lab; GRANT SELECT ON ALL TABLES IN SCHEMA hrb_documents TO hrb_docs_lab; GRANT INSERT,UPDATE ON hrb_documents.invoice,hrb_documents.telemetry,hrb_documents.assignment,hrb_documents.source TO hrb_docs_lab")
  await owner.query("INSERT INTO hrb_documents.source VALUES ('lab-a','src-1',$1,'STORE-7',true),('lab-a','src-2',$2,'STORE-7',true),('lab-a','src-3',$3,'STORE-7',true)",[sha(pdf),sha(modified),sha(rejected)])
  await owner.query("INSERT INTO hrb_documents.assignment VALUES ('lab-a','device-1','vehicle-1','trip-1',now()-interval '1 hour',now()+interval '1 hour',80,'key-7',true)")
  pool={connect:async()=>{
    const c=await owner.connect()
    await c.query('SET ROLE hrb_docs_lab')
    return c
  }}
})
test.after(async()=>owner.end())

test('15 approved source, concurrent deduplication and independent review',async()=>{
  const capture=actor('supplier',['invoice.capture']).capture
  const reviewer=actor('reviewer',['invoice.review'])
  await assert.rejects(capture('src-1',modified),/UNVERIFIED_SOURCE/)
  await assert.rejects(actor('other',['invoice.capture'],'lab-b').capture('src-1',pdf),/UNVERIFIED_SOURCE/)
  const receipts=await Promise.all(Array.from({length:4},()=>capture('src-1',pdf)))
  assert.equal(receipts.filter(r=>!r.replayed).length,1)
  await assert.rejects(capture('src-2',modified),/INVOICE_NUMBER_CONFLICT/)
  await assert.rejects(actor('supplier',['invoice.review']).review(sha(pdf),'ACCEPT'),/REVIEW_DENIED/)
  const accepted=await reviewer.review(sha(pdf),'ACCEPT')
  assert.equal(accepted.status,'PROPOSED')
  assert.equal(accepted.proposal.posted,false)
  assert.equal(accepted.proposal.debit.reduce((s,r)=>s+r.amount,0),accepted.proposal.credit[0].amount)
  assert.equal((await reviewer.review(sha(pdf),'ACCEPT')).replayed,true)
  await assert.rejects(reviewer.review(sha(pdf),'REJECT'),/ALREADY_REVIEWED/)
})

test('15 explicit rejection yields no proposal and cannot turn into acceptance',async()=>{
  const saved=await actor('writer',['invoice.capture']).capture('src-3',rejected)
  const reviewer=actor('reviewer',['invoice.review'])
  const decision=await reviewer.review(saved.digest,'REJECT')
  assert.equal(decision.status,'REJECTED')
  assert.equal(decision.proposal,null)
  await assert.rejects(reviewer.review(saved.digest,'ACCEPT'),/ALREADY_REVIEWED/)
})
const message={tenant,event:'evt-1',device:'device-1',trip:'trip-1',vehicle:'vehicle-1',lat:24.7,lon:46.6,at:new Date().toISOString(),speed:86}
function signed(frame) {
  const bytes=Buffer.from(JSON.stringify(frame))
  return [bytes,createHmac('sha256',key).update(bytes).digest('hex')]
}
test('24 signed device message creates one persisted alert and location on the assigned trip',async()=>{
  const receive=actor('service',['fleet.telemetry']).telemetry
  const results=await Promise.all(Array.from({length:12},()=>receive(...signed(message))))
  assert.equal(results.filter(r=>!r.replayed).length,1)
  const event=results[0]
  assert.equal(event.alert.type,'SPEED_LIMIT_EXCEEDED')
  assert.equal(event.alert.source,event.digest)
  assert.equal(event.trip,'trip-1')
  assert.equal(event.location.lat,24.7)
  await assert.rejects(receive(...signed({...message,speed:77})),/EVENT_CONFLICT/)
  assert.equal((await receive(...signed({...message,speed:80,event:'evt-2'}))).alert,null)
  const c=await pool.connect()
  try{
    await c.query('BEGIN')
    for (const [id,expected] of [['lab-b',0],['lab-a',1]]) {
      await c.query("SELECT set_config('hrb.local_tenant',$1,true)",[id])
      const r=await c.query("SELECT receipt FROM hrb_documents.telemetry WHERE receipt->'alert'->>'type'='SPEED_LIMIT_EXCEEDED'")
      assert.equal(r.rowCount,expected)
      const proposals=await c.query("SELECT * FROM hrb_documents.invoice WHERE status='PROPOSED'")
      assert.equal(proposals.rowCount,expected)
    }
    await c.query('ROLLBACK')
  }finally{c.release()}
})
test('24 unauthorized, foreign, stale, unassigned, corrupted and invalid positions rejected',async()=>{
  await assert.rejects(actor('guest',[]).telemetry(...signed(message)),/FORBIDDEN/)
  const receive=actor('service',['fleet.telemetry']).telemetry
  await assert.rejects(receive(signed(message)[0],'0'.repeat(64)),/BAD_SIGNATURE/)
  for (const [change,why] of [[{tenant:'lab-b'},/FRAME_SCOPE/],[{vehicle:'X'},/NO_ACTIVE_TRIP/],
    [{at:'2020-01-01T00:00:00.000Z'},/STALE_LOCATION/],[{lat:91},/INVALID_LOCATION/]]) {
    await assert.rejects(receive(...signed({...message,...change})),why)
  }
})
