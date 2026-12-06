"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, timingSafeEqual, createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const hash = x => createHash("sha256").update(x).digest("hex");
const normalize = x => x.trim().normalize("NFC").replace(/\s+/g," ").toLowerCase();
const maxAmount = 100000000;
function createApp({ dbPath, accessCode, secure = false, uiPath = path.join(__dirname,"index.html") }) {
  if (typeof accessCode !== "string" || accessCode.length < 16) throw Error("A strong shop access code is required");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  db.exec(
    "CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', identity TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL);" +
    "CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), kind TEXT NOT NULL CHECK(kind IN ('debt','payment')), amount INTEGER NOT NULL CHECK(amount>0), balance INTEGER NOT NULL CHECK(balance>=0), request_id TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);" +
    "CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);" 
  );
  const clients = new Set(), attempts = new Map();
  const rows = "SELECT l.id,l.customer_id,c.name,l.kind,l.amount,l.balance,l.created_at FROM ledger l JOIN customers c ON c.id=l.customer_id";
  function send(res,status,body) {
    res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    res.end(JSON.stringify(body));
  }
  function fail(status,code){const e=Error(code);e.status=status;throw e;}
  function cookie(req){return (req.headers.cookie||"").match(/(?:^|;\s*)hrb_shop=([a-f0-9]{64})(?:;|$)/)?.[1];}
  function auth(req){const token=cookie(req);return token&&db.prepare("SELECT 1 FROM sessions WHERE token_hash=? AND expires>?").get(hash(token),Date.now());}
  async function body(req) {
    if (!(req.headers["content-type"]||"").startsWith("application/json")) fail(415,"invalid");
    let raw="", n=0;
    for await(const chunk of req){n+=chunk.length;if(n>16384)fail(413,"invalid");raw+=chunk.toString("utf8");}
    try {const b=JSON.parse(raw);if(!b||Array.isArray(b)||typeof b!=="object")fail(400,"invalid");return b;}
    catch {fail(400,"invalid");}
  }
  function getBalance(id){return db.prepare("SELECT balance FROM ledger WHERE customer_id=? ORDER BY id DESC LIMIT 1").get(id)?.balance??0;}
  function event(res,row){res.write("id: "+row.id+"\nevent: ledger\ndata: "+JSON.stringify(row)+"\n\n");}
  function broadcast(row){for(const c of clients){try{event(c.res,row);}catch{clients.delete(c);c.res.destroy();}}}
  function refresh(){for(const c of clients){try{c.res.write("event: refresh\ndata: {}\n\n");}catch{clients.delete(c);c.res.destroy();}}}
  const server = http.createServer(async(req,res)=>{
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("X-Content-Type-Options","nosniff");
    try{
      const url=new URL(req.url,"http://localhost"), p=url.pathname;
      if(req.method==="GET"&&p==="/"){
        res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
        return res.end(fs.readFileSync(uiPath));
      }
      if(req.method==="GET"&&p==="/manifest.webmanifest"){
        res.writeHead(200,{"Content-Type":"application/manifest+json"});
        return res.end(JSON.stringify({name:"HRB Grocery Ledger",short_name:"HRB Ledger",start_url:"/",display:"standalone",background_color:"#f4f7f6",theme_color:"#164d3d",lang:"ar",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]}));
      }
      if(req.method==="GET"&&p==="/icon.svg"){
        res.writeHead(200,{"Content-Type":"image/svg+xml"});
        return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="32" fill="#164d3d"/><rect x="44" y="36" width="104" height="120" rx="12" fill="white"/><path d="M64 68h64M64 96h64M64 124h40" stroke="#164d3d" stroke-width="9" stroke-linecap="round"/></svg>');
      }
      if(req.method==="POST"&&p==="/api/join"){
        const ip=req.socket.remoteAddress||"local", now=Date.now();
        for(const [key,value] of attempts) if(value.until<now)attempts.delete(key);
        const a=attempts.get(ip)||{count:0,until:now+600000};
        if(a.count>=8)fail(429,"tooMany");
        const b=await body(req);
        if(typeof b.code!=="string"||!timingSafeEqual(Buffer.from(hash(b.code.trim())),Buffer.from(hash(accessCode)))){
          a.count++;attempts.set(ip,a);fail(401,"wrongCode");
        }
        attempts.delete(ip);
        const token=randomBytes(32).toString("hex");
        db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
        db.prepare("INSERT INTO sessions(token_hash,expires) VALUES(?,?)").run(hash(token),now+2592000000);
        res.setHeader("Set-Cookie","hrb_shop="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000"+(secure?"; Secure":""));
        return send(res,200,{ok:true});
      }
      if(!p.startsWith("/api/"))fail(404,"invalid");
      if(!auth(req))fail(401,"join");
      if(req.method==="POST"&&p==="/api/leave"){
        await body(req);const digest=hash(cookie(req));db.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest);
        for(const c of clients)if(c.digest===digest)c.res.end();
        res.setHeader("Set-Cookie","hrb_shop=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"+(secure?"; Secure":""));
        return send(res,200,{ok:true});
      }
      if(req.method==="GET"&&p==="/api/state"){
        const customers=db.prepare("SELECT c.id,c.name,c.detail,COALESCE((SELECT balance FROM ledger WHERE customer_id=c.id ORDER BY id DESC LIMIT 1),0) balance FROM customers c ORDER BY c.name,c.id").all();
        const history=db.prepare(rows+" ORDER BY l.id DESC LIMIT 100").all();
        return send(res,200,{customers,history,lastId:history[0]?.id??0});
      }
      if(req.method==="GET"&&p==="/api/events"){
        const after=Math.max(Number(url.searchParams.get("after"))||0,Number(req.headers["last-event-id"])||0);
        if(!Number.isSafeInteger(after)||after<0)fail(400,"invalid");
        res.writeHead(200,{"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive","X-Accel-Buffering":"no"});
        res.write(": connected\n\n");
        for(const row of db.prepare(rows+" WHERE l.id>? ORDER BY l.id").all(after))event(res,row);
        const c={res,digest:hash(cookie(req))};clients.add(c);
        res.on("close",()=>clients.delete(c));return;
      }
      if(req.method==="POST"&&p==="/api/customers"){
        const b=await body(req);
        if(typeof b.name!=="string"||typeof b.detail!=="string"||!b.name.trim()||b.name.trim().length>100||b.detail.trim().length>100)fail(400,"invalid");
        const name=b.name.trim(),detail=b.detail.trim(),identity=JSON.stringify([normalize(name),normalize(detail)]);
        const existing=db.prepare("SELECT id FROM customers WHERE identity=?").get(identity);
        if(existing)fail(409,"duplicateCustomer");
        const result=db.prepare("INSERT INTO customers(name,detail,identity,created_at) VALUES(?,?,?,?)").run(name,detail,identity,new Date().toISOString());
        refresh();return send(res,201,{id:Number(result.lastInsertRowid)});
      }
      if(req.method==="POST"&&p==="/api/ledger"){
        const b=await body(req);
        if(!Number.isSafeInteger(b.customerId)||b.customerId<1||!["debt","payment"].includes(b.kind)||!Number.isSafeInteger(b.amount)||b.amount<1||b.amount>maxAmount||typeof b.requestId!=="string"||!/^[a-zA-Z0-9-]{16,80}$/.test(b.requestId))fail(400,"invalid");
        let row,duplicate=false;
        db.exec("BEGIN IMMEDIATE");
        try{
          const previous=db.prepare("SELECT id,customer_id,kind,amount FROM ledger WHERE request_id=?").get(b.requestId);
          if(previous){
            if(previous.customer_id!==b.customerId||previous.kind!==b.kind||previous.amount!==b.amount)fail(409,"duplicateRequest");
            row=db.prepare(rows+" WHERE l.id=?").get(previous.id);duplicate=true;
          }else{
            if(!db.prepare("SELECT id FROM customers WHERE id=?").get(b.customerId))fail(404,"noCustomer");
            const balance=getBalance(b.customerId)+(b.kind==="debt"?b.amount:-b.amount);
            if(balance<0)fail(409,"overpayment");
            if(!Number.isSafeInteger(balance))fail(400,"invalid");
            const r=db.prepare("INSERT INTO ledger(customer_id,kind,amount,balance,request_id,created_at) VALUES(?,?,?,?,?,?)").run(b.customerId,b.kind,b.amount,balance,b.requestId,new Date().toISOString());
            row=db.prepare(rows+" WHERE l.id=?").get(r.lastInsertRowid);
          }
          db.exec("COMMIT");
        }catch(e){db.exec("ROLLBACK");throw e;}
        if(!duplicate)broadcast(row);
        return send(res,duplicate?200:201,{row,duplicate});
      }
      fail(404,"invalid");
    }catch(e){if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:"serverError"});else res.destroy();}
  });
  const timer=setInterval(()=>{for(const c of clients){if(!db.prepare("SELECT 1 FROM sessions WHERE token_hash=? AND expires>?").get(c.digest,Date.now())){c.res.end();continue;}try{c.res.write(": heartbeat\n\n");}catch{c.res.destroy();}}},15000);
  timer.unref();
  server.on("close",()=>{clearInterval(timer);db.close();});
  return server;
}
if(require.main===module){
  const folder=process.env.HRB_DATA_DIR||path.join(__dirname,"data");
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,"access-code.txt");
  if(!fs.existsSync(file))fs.writeFileSync(file,randomBytes(16).toString("hex"),{mode:0o600,flag:"wx"});
  const code=fs.readFileSync(file,"utf8").trim();
  const host=process.env.HRB_HOST||"127.0.0.1",port=Number(process.env.HRB_PORT||8787);
  createApp({dbPath:path.join(folder,"ledger.sqlite"),accessCode:code,secure:process.env.HRB_HTTPS==="1"}).listen(port,host,()=>console.log("HRB Grocery Ledger listening on "+host+":"+port));
}
module.exports={createApp};
