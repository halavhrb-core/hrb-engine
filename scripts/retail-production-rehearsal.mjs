/**
 * Local, destructive-to-fixture test only. Use a fresh, migrated PostgreSQL 16
 * cluster in an isolated runner, then discard it. Run pnpm build first.
 * TZ=Asia/Riyadh HRB_TEST_DATABASE_URL=... HRB_TEST_SOURCE_SHA=$(git rev-parse HEAD) \
 * node scripts/retail-production-rehearsal.mjs
 * Requires Playwright Chromium (or CHROMIUM_EXECUTABLE_PATH). Optionally set
 * HRB_TEST_RECEIPT_PDF to an unused file path for the POS printout.
 * The candidate ref is a local test fixture, not a production identity claim.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { hash, Algorithm } from '@node-rs/argon2';
import pg from 'pg';

const host = '127.0.0.1';
const sha = process.env.HRB_TEST_SOURCE_SHA;
assert.match(sha ?? '', /^[a-f0-9]{40}$/);
assert.equal(process.env.TZ, 'Asia/Riyadh');
assert(!process.env.K_SERVICE && !process.env.K_REVISION, 'Local sandbox required');
const url = new URL(process.env.HRB_TEST_DATABASE_URL ?? 'file:///missing');
assert(['postgres:', 'postgresql:'].includes(url.protocol));
assert.equal(url.hostname, host);
assert(!url.search && !url.hash && url.port);
assert.match(url.pathname, /^\/hrb_test(?:_[a-z0-9]+)?$/);
const db = new pg.Client({host, port: Number(url.port), database: url.pathname.slice(1),
  user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), ssl: false});
const sql = async (query, args = []) => (await db.query(query, args)).rows;
const secret = () => randomBytes(32).toString('hex');
const digest = data => createHash('sha256').update(data).digest('hex');
const report = {localOnly:true, startedAt:new Date().toISOString(), sourceCandidate:sha,
  appSha256:digest(readFileSync('dist/index.js')), node:process.version, timeZone:process.env.TZ,
  mode:'production', redis:false, smtp:'authenticated loopback', externalEmails:0, requests:[]};

// A private SMTP sink bound to loopback. Accept only this run's synthetic
// recipients and per-run credentials. Keep the verification code only in RAM.
const smtpUser = 'signup@local.invalid';
const smtpPass = secret();
const expected = Buffer.from('\0'+smtpUser+'\0'+smtpPass).toString('base64');
const delivery = new Map();
const smtp = createServer(socket => {
  socket.setEncoding('utf8');
  socket.setTimeout(10000, () => socket.destroy());
  const line = text => socket.write(text+'\r\n');
  let pending='', inData=false, msg='', authed=false, recipient='';
  line('220 localhost test sink');
  socket.on('error', () => socket.destroy());
  socket.on('data', chunk => {
    pending += chunk;
    if (pending.length + msg.length > 65536) return socket.destroy();
    let i;
    while ((i=pending.indexOf('\r\n'))>=0) {
      const value=pending.slice(0,i);
      pending=pending.slice(i+2);
      if (inData) {
        if (value!=='.') { msg+=value+'\r\n'; continue; }
        const [header,...parts]=msg.split('\r\n\r\n');
        const raw=parts.join('\r\n\r\n');
        const body=/content-transfer-encoding: base64/i.test(header)
          ? Buffer.from(raw,'base64').toString()
          : raw.replace(/=\r\n/g,'').replace(/=([0-9a-f]{2})/gi,(_,s)=>String.fromCharCode(parseInt(s,16)));
        const code=body.match(/>(\d{6})</)?.[1];
        if(code) delivery.set(recipient,code);
        msg=''; recipient=''; inData=false; line(code?'250 OK':'550 Invalid message');
      } else if (/^(EHLO|HELO) /i.test(value)) line('250-localhost\r\n250 AUTH PLAIN');
      else if(value==='AUTH PLAIN '+expected) {authed=true;line('235 OK');}
      else if(authed && /^MAIL FROM:/i.test(value)) line('250 OK');
      else if(authed && /^RCPT TO:<.+>$/.test(value) && delivery.has(value.slice(9,-1))){
        recipient=value.slice(9,-1); line('250 OK');
      } else if(recipient && value==='DATA'){inData=true;line('354 Send');}
      else if(value==='QUIT'){socket.end('221 Bye\r\n');}
      else line('550 Refused');
    }
  });
});

const work=mkdtempSync(resolve(tmpdir(),'hrb-local-pos-'));
const dir=resolve(work,sha);
let browser, app, baseURL;
const namespace='retailOperationalControls.closureAutomation.visual.';
const salePath=namespace+'postEmergencySale';
const barcode='6281234567890';
const context = async () => {
  const ctx=await browser.newContext({baseURL,locale:'ar-SA',timezoneId:'Asia/Riyadh',serviceWorkers:'block'});
  await ctx.route('**/*', route => new URL(route.request().url()).origin===baseURL ? route.continue() : route.abort());
  ctx.setDefaultTimeout(10000);
  return ctx;
};
async function api(ctx,path,data,status=200) {
  const res = await ctx.request.fetch(path,{method:data?'POST':'GET',data,maxRedirects:0,timeout:10000});
  report.requests.push([path.split('?')[0],res.status()]);
  if(res.status()!==status) throw Error(path.split('?')[0]+' expected '+status+' got '+res.status());
  return res.json();
}
async function rpc(ctx,name,input,write=false,status=200){
  const payload={json:input};
  const uri='/api/trpc/'+name+(!write && input!==undefined?'?input='+encodeURIComponent(JSON.stringify(payload)):'');
  const result=await api(ctx,uri,write?payload:undefined,status);
  if(status!==200) return result.error.json.data.code;
  return result.result.data.json;
}

async function enroll(label, stock) {
  const owner=await context();
  const email=randomUUID()+'@example.invalid';
  delivery.set(email,null);
  const businessName='بقالة تجريبية '+label;
  await api(owner,'/api/auth/subscription/start',{email},202);
  assert(delivery.get(email), 'SMTP verification email absent');
  const input={email,code:delivery.get(email),ownerName:'مالك تجريبي '+label,businessName};
  delivery.delete(email);
  const {tenantId}=await api(owner,'/api/auth/subscription/verify',input,201);
  await api(owner,'/api/auth/subscription/verify',input,401);
  const sub=await api(owner,'/api/subscription/status');
  assert.equal(sub.tenantId,tenantId);
  assert(sub.entitled && sub.status==='TRIAL');
  assert.equal(await rpc(owner,'inventory.readiness',undefined,false,412),'PRECONDITION_FAILED');

  // Model independent, externally reviewed admission evidence as test data.
  // No HTTP guard, OTP check, or authorization middleware is replaced.
  await sql("INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by) VALUES($1,$2,'VERIFIED',now(),'test-fixture')",[tenantId,businessName]);
  const approved=await sql("UPDATE legal_data_admissions SET status='APPROVED',isolation_revision='test',privacy_notice_version='test',dpa_version='test',retention_policy_version='test',incident_response_version='test',data_residency_reviewed=true,approved_by='test-fixture',approved_at=now() WHERE tenant_id=$1 AND status='LOCKED' RETURNING tenant_id",[tenantId]);
  assert.equal(approved.length,1);
  const {id:branchId}=await rpc(owner,'siteOperations.saveSite',{code:'SHOP-'+label,name:businessName,profile:{type:'store'}},true);
  const {id:itemId}=await rpc(owner,'inventory.createGroceryItem',{name:'حليب '+label,barcode,sellPrice:11.5,vatRate:15,costPrice:7},true);
  const move=await rpc(owner,'inventory.moveStock',{sector:'grocery',itemId,type:'purchase',quantity:stock,expectedQuantity:0},true);
  assert.equal(move.quantityAfter,stock);

  // Employee identity fixture. Session and permissions are obtained through
  // normal password login and the tenant owner's grantScope procedure.
  const openId='cashier-'+randomUUID(), password=secret();
  const cashierEmail=openId+'@example.invalid';
  const [user]=await sql("INSERT INTO users(openid,name,email,loginmethod,role,tenant_id,status) VALUES($1,$2,$3,'password','user',$4,'active') RETURNING id",[openId,'موظف '+label,cashierEmail,tenantId]);
  await sql('INSERT INTO user_password_credentials(user_id,password_hash) VALUES($1,$2)',[user.id,await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1})]);
  await sql("INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status) VALUES($1,$2,'member','active')",[openId,tenantId]);
  const scope={branchId,cashDrawerRef:'TILL-'+label};
  const grant=await rpc(owner,'retailOperationalControls.grantScope',{...scope,userOpenId:openId,roleKey:'CASHIER_BUYER',permittedActions:['BRANCH_OPERATIONS_READ']},true);
  assert.equal(grant.state,'ACTIVE');
  const cashier=await context();
  await api(cashier,'/api/auth/login',{email:cashierEmail,password});
  const me=await rpc(cashier,'auth.me');
  assert.equal(me.tenantId,tenantId);
  assert.equal(me.role,'user');
  assert.equal(me.tenantRole,'cashier_buyer');
  return {owner,cashier,tenantId,scope,itemId,stock,cashierId:user.id};
}

async function isolate(a,b) {
  assert.notEqual(a.tenantId,b.tenantId);
  assert.notEqual(a.itemId,b.itemId);
  for(const [own,other] of [[a,b],[b,a]]){
    const list=await rpc(own.owner,'inventory.listGroceryItems',{search:barcode});
    assert.deepEqual(list.map(item=>item.id),[own.itemId]);
    const lookup=await rpc(own.cashier,namespace+'lookupEmergencyBarcode',{...own.scope,code:barcode});
    assert.deepEqual(lookup.matches.map(item=>item.id),[own.itemId]);
    assert.equal(await rpc(own.cashier,namespace+'lookupEmergencyBarcode',{...other.scope,code:barcode},false,403),'FORBIDDEN');
    const crossSale={...own.scope,saleRef:randomUUID(),sourceKind:'MANUAL',paymentMethod:'CASH',lines:[{sector:'grocery',itemId:other.itemId,quantity:1}]};
    assert.equal(await rpc(own.cashier,salePath,crossSale,true,404),'NOT_FOUND');
  }
  report.isolation={sameBarcodeDifferentItems:true,bothForeignScopesRejected:403,bothForeignItemSalesRejected:404};
}

async function sell(a,b){
  const page=await a.cashier.newPage();
  await page.goto('/retail/pos',{waitUntil:'domcontentloaded'});
  const field=page.getByPlaceholder(/باركود أو رمز الصنف/);
  await field.waitFor();
  const quantity=page.getByRole('button',{name:'زيادة الكمية'}).locator('..').locator('span');
  for(const count of [1,2,2]) {
    await field.pressSequentially(barcode,{delay:8});
    await field.press('Enter');
    await quantity.filter({hasText:String(count)}).waitFor();
  }
  await page.getByText(/بلغت الحد المتاح في المخزون/).waitFor();
  assert.equal(await quantity.textContent(),'2');
  await page.getByRole('button',{name:'نقدي',exact:true}).click();
  // Force an actual overlap. The browser waits for our stock row and the
  // duplicate HTTP request must wait for the browser's sale reference.
  const waitForBlock = async (pid,lockType) => {
    for(let attempt=0;attempt<100;attempt++){
      const [blocked]=await sql(`SELECT pid FROM pg_locks
        WHERE NOT granted AND locktype=$2 AND $1::int=ANY(pg_blocking_pids(pid))`,[pid,lockType]);
      if(blocked) return blocked.pid;
      await wait(40);
    }
    throw Error('Missing overlap on '+lockType);
  };
  await sql('BEGIN');
  let concurrent, browserResult;
  try {
    const [{pid}]=await sql('SELECT pg_backend_pid() AS pid FROM grocery_items WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[a.tenantId,a.itemId]);
    browserResult=page.waitForResponse(r=>r.url().includes(salePath) && r.request().method()==='POST');
    browserResult.catch(()=>{});
    const [request]=await Promise.all([
      page.waitForRequest(r=>r.url().includes(salePath) && r.method()==='POST'),
      page.getByRole('button',{name:'إتمام البيع وخصم المخزون'}).click(),
    ]);
    const writer=await waitForBlock(pid,'transactionid');
    for(const control of [field,page.getByRole('button',{name:'زيادة الكمية'}),page.getByRole('button',{name:'نقدي',exact:true})]){
      assert(await control.isDisabled(),'Cart inputs must be locked during checkout');
    }
    concurrent=a.cashier.request.post(request.url(),{data:request.postData(),headers:{'content-type':'application/json'},maxRedirects:0,timeout:12000});
    concurrent.catch(()=>{});
    await waitForBlock(writer,'advisory');
  } finally {
    await sql('ROLLBACK');
  }
  const [posted,duplicate]=await Promise.all([browserResult,concurrent]);
  assert.equal(posted.status(),200);
  assert.equal(duplicate.status(),200);
  const body=posted.request().postData();
  const batch=JSON.parse(body);
  const saleInput=(batch[0] ?? batch).json;
  assert.deepEqual(saleInput.lines,[{sector:'grocery',itemId:a.itemId,quantity:2}]);
  const data=await posted.json();
  const result=(data[0] ?? data).result.data.json;
  assert.equal(result.replayed,false);
  const duplicateData=await duplicate.json();
  assert.deepEqual((duplicateData[0]??duplicateData).result.data.json,{...result,replayed:true});
  assert.equal(result.fiscalState,'OPERATIONAL_RECEIPT_ONLY');
  assert.equal(result.status,'POSTED');
  assert.match(result.receipt_number,/^EPOS-/);
  assert.equal(Number(result.total),23);
  await page.getByText('إيصال تشغيلي '+result.receipt_number).waitFor();
  const [popup]=await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button',{name:'طباعة الإيصال التشغيلي'}).click(),
  ]);
  await popup.getByText(result.receipt_number,{exact:true}).waitFor();
  const printable=await popup.locator('body').innerText();
  assert(printable.includes('إيصال تشغيلي') && printable.includes('23.00'));
  const pdf=await popup.pdf({format:'A5'});
  assert.equal(pdf.slice(0,4).toString(),'%PDF');
  if(process.env.HRB_TEST_RECEIPT_PDF) writeFileSync(process.env.HRB_TEST_RECEIPT_PDF,pdf,{flag:'wx'});
  const stock=async shop=>Number((await sql('SELECT quantity FROM grocery_items WHERE tenant_id=$1 AND id=$2',[shop.tenantId,shop.itemId]))[0].quantity);
  assert.equal(await stock(a),0);
  const replay=await a.cashier.request.post(posted.url(),{data:body,headers:{'content-type':'application/json'},maxRedirects:0});
  assert.equal(replay.status(),200);
  const response=await replay.json();
  const again=(response[0]??response).result.data.json;
  assert.equal(again.replayed,true);
  assert.equal(again.sale_id,result.sale_id);
  assert.equal(again.receipt_number,result.receipt_number);
  for(const change of [{paymentMethod:'CARD'},{lines:[{...saleInput.lines[0],quantity:1}]}]){
    // Preserve tRPC's SuperJSON metadata for optional fields on the wire.
    const changed=JSON.parse(body);
    Object.assign((changed[0]??changed).json,change);
    const res=await a.cashier.request.post(posted.url(),{data:changed,maxRedirects:0});
    assert.equal(res.status(),409);
    const denied=await res.json();
    assert.equal((denied[0]??denied).error.json.data.code,'CONFLICT');
    report.requests.push(['/api/trpc/'+salePath,res.status()]);
  }
  assert.equal(await stock(a),0);
  assert.equal(await stock(b),b.stock);
  const records=await sql("SELECT sale_id,receipt_number,subtotal,vat_total,total,source_kind,payment_method,cashier_user_id FROM retail_emergency_sales WHERE tenant_id=$1 AND sale_ref=$2",[a.tenantId,saleInput.saleRef]);
  assert.equal(records.length,1);
  const [record]=records;
  assert.equal(record.source_kind,'KEYBOARD_WEDGE_SCANNER');
  assert.equal(record.sale_id,result.sale_id);
  assert.equal(record.cashier_user_id,a.cashierId);
  assert.equal(record.payment_method,'CASH');
  assert.equal(Number(record.total),23);
  assert.equal(Number(record.vat_total),3);
  const movements=await sql("SELECT quantity,quantity_before,quantity_after FROM grocery_movements WHERE tenant_id=$1 AND movement_type='sale'",[a.tenantId]);
  assert.deepEqual(movements,[{quantity:2,quantity_before:2,quantity_after:0}]);
  const receiptRows=await rpc(a.cashier,namespace+'recentEmergencySales',a.scope);
  assert.deepEqual(receiptRows.map(row=>row.receipt_number),[record.receipt_number]);
  assert.deepEqual(await rpc(b.cashier,namespace+'recentEmergencySales',b.scope),[]);
  report.sale={...record,saleRef:saleInput.saleRef,stockA:[a.stock,0,0],stockB:[b.stock,b.stock],movements,
    successfulScans:2,thirdScan:'stock ceiling warning',posted:posted.status(),sameBodyReplay:replay.status(),sameReceipt:true,
    concurrentReplay:duplicate.status(),overlapVerified:true,lockedDuringSave:true,changedQuantity:409,changedPayment:409,
    fiscalState:result.fiscalState,printPdfSha256:digest(pdf)};
}

async function start(){
  await db.connect();
  const [dbInfo]=await sql("SELECT current_database() AS db, current_setting('server_version') AS version, current_setting('TimeZone') AS zone, host(inet_server_addr()) AS host");
  assert.equal(dbInfo.db,url.pathname.slice(1));
  assert.equal(dbInfo.host,host);
  assert.match(dbInfo.version,/^16\./);
  assert.equal(dbInfo.zone,'Asia/Riyadh');
  const [schema]=await sql("SELECT count(*)::int AS clocks FROM information_schema.columns WHERE table_schema='public' AND table_name='otp_codes' AND column_name IN ('created_at','used_at','expires_at') AND data_type='timestamp with time zone'");
  assert.equal(schema.clocks,3,'Missing OTP migration 0073');
  assert.equal((await sql('SELECT 1 FROM users UNION ALL SELECT 1 FROM tenants LIMIT 1')).length,0,'Require empty synthetic tenant database');
  report.postgres=dbInfo;
  mkdirSync(dir,{recursive:true});
  for(const p of ['dist/index.js','dist/public','dist/smart-edge','package.json']){
    cpSync(p,resolve(dir,p),{recursive:true});
  }
  cpSync('dist/hrb-private',dir,{recursive:true});
  symlinkSync(resolve('node_modules'),resolve(dir,'node_modules'),'dir');
  const refs=resolve(work,'repo/.git/refs/remotes/origin');
  mkdirSync(refs,{recursive:true});
  writeFileSync(resolve(refs,'hrb-phase3-orchestration'),sha+'\n');
  smtp.listen(0,host);
  await once(smtp,'listening');
  const port=8080;
  baseURL='http://'+host+':'+port;
  const env={NODE_ENV:report.mode,TZ:report.timeZone,PORT:String(port),DATABASE_URL:url.href,
    JWT_SECRET:secret(),HRB_ENCRYPTION_KEY:secret(),HRB_SECRET_ENCRYPTION_KEY:secret(),SMTP_HOST:host,
    SMTP_PORT:String(smtp.address().port),SMTP_USER:smtpUser,SMTP_PASS:smtpPass,SMTP_FROM:'no-reply@local.invalid',
    PUBLIC_APP_URL:baseURL,HRB_REPO_DIR:resolve(work,'repo')};
  app=spawn(process.execPath,['dist/index.js'],{cwd:dir,env,stdio:['ignore','pipe','ignore']});
  let listening=false;
  app.stdout.on('data',chunk=>{if(chunk.toString().includes('HRB server listening on http://localhost:'+port+'/')) listening=true;});
  for(let j=0;j<80 && !listening && app.exitCode===null;j++)await wait(200);
  assert(listening,'Local candidate did not start');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,headless:true});
  report.browser=browser.version();
  const publicCtx=await context();
  assert.equal((await api(publicCtx,'/api/health')).ok,true);
  const version=await api(publicCtx,'/api/version');
  assert.equal(version.commit,sha);
  assert.equal(version.canonicalHead,sha);
  report.localReleaseFixture={port,commit:sha,canonicalHead:sha};
  const ready=await api(publicCtx,'/ready');
  assert(ready.dependencies.some(dep=>dep.name==='database' && dep.state==='ok'));
  assert(ready.ready && ready.release.canonicalAligned);
  assert.equal(ready.release.commit,sha);
  assert.equal(ready.release.assetDigest,digest(readFileSync('dist/public/index.html')));
  report.frontendSha256=ready.release.assetDigest;
  await api(publicCtx,'/api/subscription/status',undefined,401);
}
try {
  await start();
  const a=await enroll('A',2), b=await enroll('B',7);
  report.tenants=[a,b].map(({tenantId,scope,itemId})=>({tenantId,scope,itemId}));
  report.fixtures=['independent synthetic registration/admission evidence','cashier identity, password verifier and basic membership'];
  await isolate(a,b);
  await sell(a,b);
  console.log(JSON.stringify({...report,pass:true,finishedAt:new Date().toISOString()},null,2));
} catch(error) {
  console.error('Rehearsal failed after',report.requests.slice(-4));
  throw error;
} finally {
  await browser?.close();
  app?.kill('SIGTERM');
  smtp.close();
  await db.end();
  rmSync(work,{recursive:true,force:true});
}
