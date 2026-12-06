"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {createApp}=require("./server.cjs");
test("two devices share debt, payment, notifications and duplicate protection",async()=>{
  const code="test-shop-code-1234567890";
  const server=createApp({dbPath:":memory:",accessCode:code});
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const base="http://127.0.0.1:"+server.address().port;
  const abort=new AbortController();
  async function request(p,body,cookie){
    const r=await fetch(base+"/api/"+p,{method:body===undefined?"GET":"POST",headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,cookie:r.headers.get("set-cookie")?.split(";")[0],body:await r.json()};
  }
  try{
    assert.equal((await request("state")).status,401);
    assert.equal((await request("join",{code:"wrong"})).status,401);
    const a=(await request("join",{code})).cookie,b=(await request("join",{code})).cookie;
    assert.ok(a&&b&&a!==b);
    const c=await request("customers",{name:"Test customer",detail:""},a);
    assert.equal(c.status,201);
    assert.equal((await request("customers",{name:"test  customer",detail:""},b)).status,409);
    const customerId=c.body.id;
    const streamA=await fetch(base+"/api/events?after=0",{headers:{Cookie:a},signal:abort.signal});
    const streamB=await fetch(base+"/api/events?after=0",{headers:{Cookie:b},signal:abort.signal});
    const readerA=streamA.body.getReader(),readerB=streamB.body.getReader();
    const decoder=new TextDecoder();
    function streamReader(reader){let buffer="";return async()=>{for(;;){const pos=buffer.indexOf("\n\n");if(pos>=0){const block=buffer.slice(0,pos);buffer=buffer.slice(pos+2);if(block.includes("event: ledger"))return JSON.parse(block.split("\n").find(x=>x.startsWith("data: ")).slice(6));}else{const {done,value}=await reader.read();assert.ok(!done);buffer+=decoder.decode(value,{stream:true});}}};}
    const nextA=streamReader(readerA),nextB=streamReader(readerB);
    const debt={customerId,kind:"debt",amount:3000,requestId:"test-debt-request-0001"};
    assert.equal((await request("ledger",debt,a)).status,201);
    assert.equal((await nextA()).balance,3000);
    assert.equal((await nextB()).balance,3000);
    assert.equal((await request("ledger",debt,b)).body.duplicate,true);
    const payment={customerId,kind:"payment",amount:1000,requestId:"test-payment-request-0001"};
    assert.equal((await request("ledger",payment,b)).status,201);
    assert.equal((await nextA()).balance,2000);
    assert.equal((await nextB()).balance,2000);
    assert.equal((await request("ledger",{...payment,amount:999},b)).status,409);
    assert.equal((await request("ledger",{...payment,amount:2001,requestId:"test-payment-over-0002"},b)).status,409);
    const [sa,sb]=await Promise.all([request("state",undefined,a),request("state",undefined,b)]);
    assert.deepEqual(sa.body,sb.body);assert.equal(sa.body.customers[0].balance,2000);assert.equal(sa.body.history.length,2);
    const full={customerId,kind:"payment",amount:2000,requestId:"test-payment-full-0003"};
    assert.equal((await request("ledger",full,a)).status,201);
    assert.equal((await nextA()).balance,0);assert.equal((await nextB()).balance,0);
    assert.equal((await request("state",undefined,b)).body.customers[0].balance,0);
    assert.equal((await request("leave",{},b)).status,200);
    assert.equal((await request("state",undefined,b)).status,401);
    assert.equal((await request("state",undefined,a)).status,200);
  }finally{abort.abort();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test("all three languages provide identical translation keys and the UI script parses",()=>{
  const html=fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Function(script));
  const catalog=new Function(script.slice(0,script.indexOf("const $="))+";return D")();
  assert.deepEqual(Object.keys(catalog),["ar","en","ps"]);
  for(const values of Object.values(catalog)){assert.deepEqual(Object.keys(values).sort(),Object.keys(catalog.ar).sort());assert.ok(Object.values(values).every(x=>x.trim()));}
});
