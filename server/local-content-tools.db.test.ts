import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
const url=process.env.DATABASE_URL??"";
const suite=url.startsWith("postgres")?describe:describe.skip;
const live=process.env.HRB_LOCAL_TOOLS_E2E==="true";
const prefix="local-content-"+randomUUID().slice(0,8);
const A=prefix+"-a",B=prefix+"-b";
let db:NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;
let router:typeof import("./routers/aiBusinessServices").aiBusinessServicesRouter;
const ids=new Map<string,number>();
const context=(tenantId:string,role="admin",scope=tenantId)=>({user:{id:ids.get(tenantId)!,tenantId:scope,role,tenantRole:"owner",status:"active",openId:prefix}}) as never;
suite("local content route permission, tenant audit and actual tool E2E",()=>{
 beforeAll(async()=>{
  if(!/test|verify|acceptance/.test(new URL(url).pathname))throw new Error("Disposable database required");
  db=(await (await import("./db")).getDb())!;
  for(const t of [A,B]){
   await db.execute(sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${t},${t},'full_platform',true,'{"enterprise":{"enabledModules":["ai_services"]}}'::jsonb)`);
   await db.execute(sql`INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES(${t},${t},'VERIFIED',now(),'test','{}'::jsonb)`);
   await db.execute(sql`INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew) VALUES(${t},'FULL_PLATFORM','ACTIVE',now(),false)`);
   await db.execute(sql`INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES(${t},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'test',now(),'{}'::jsonb)`);
   const user=await db.execute(sql`INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES(${prefix+t},'Synthetic Admin','test','admin',${t},'active') RETURNING id`);
   ids.set(t,Number(user.rows[0].id));
  }
  router=(await import("./routers/aiBusinessServices")).aiBusinessServicesRouter;
  if(!live)vi.stubGlobal("fetch",vi.fn(async(_url,options)=>{
   const body=String(options?.body??"");
   const language=new URLSearchParams(body).get("language");
   return new Response(JSON.stringify(language?{language:{code:language},matches:[{message:"Synthetic agreement",offset:0,length:4,replacements:[]}]}:{mime:JSON.parse(body).kind==="image"?"image/webp":"video/mp4",data:"YWJjZA==",width:800,height:800}));
  }));
 },60000);
 afterAll(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();}); // disposable DB owns cleanup; append-only audits are never deleted here
 it("rejects anonymous and unpermitted callers before processing",async()=>{
  await expect(router.createCaller({user:null} as never).proofread({text:"This are",language:"en-US"})).rejects.toMatchObject({code:"UNAUTHORIZED"});
  await expect(router.createCaller(context(A,"user")).prepareMedia({kind:"image",data:"YWJjZA==",width:1080,height:1080})).rejects.toMatchObject({code:"FORBIDDEN"});
 });
 it("routes English and Arabic text through actual admitted service and records digest-only tenant audit",async()=>{
  const a=router.createCaller(context(A));
  const en=await a.proofread({text:"This are a test.",language:"en-US"});
  const ar=await a.proofread({text:"هذه تجربة للتدقيق اللغوي.",language:"ar"});
  expect(en.matches.length).toBeGreaterThan(0);expect(ar.language).toBe("ar");
  const rows=await db.execute(sql`SELECT tenant_id,new_value FROM audit_trail WHERE entity_id=${en.correlationId}`);
  expect(rows.rows).toHaveLength(1);expect(rows.rows[0].tenant_id).toBe(A);
  expect(JSON.stringify(rows.rows)).not.toContain("This are a test.");
 },60000);
 it("rejects tenant spoofing and keeps the other caller's audit separate",async()=>{
  const a=router.createCaller(context(A)),b=router.createCaller(context(B));
  await expect(a.proofread({text:"This are",language:"en-US",tenantId:B} as never)).rejects.toMatchObject({code:"BAD_REQUEST"});
  const result=await b.proofread({text:"This are",language:"en-US"});
  const rows=await db.execute(sql`SELECT tenant_id FROM audit_trail WHERE entity_id=${result.correlationId}`);
  expect(rows.rows.map(r=>r.tenant_id)).toEqual([B]);
 },60000);
 it("returns downloadable image and video files through the HRB route",async()=>{
  const fixtures=live?JSON.parse(readFileSync("/opt/hrb-stack/selfhosted-tools/fixtures.json","utf8")):{image:"YWJjZA==",video:"YWJjZA=="};
  const caller=router.createCaller(context(A));
  const image=await caller.prepareMedia({kind:"image",data:fixtures.image,width:1080,height:1080});
  const video=await caller.prepareMedia({kind:"video",data:fixtures.video,width:1080,height:1080});
  expect(image.mime).toBe("image/webp");expect(video.mime).toBe("video/mp4");
  if(live){expect(Buffer.from(image.data,"base64").toString("ascii",8,12)).toBe("WEBP");expect(Buffer.from(video.data,"base64").toString("ascii",4,8)).toBe("ftyp");}
  expect(image.correlationId).not.toBe(video.correlationId);
 },60000);
 it("executes HRB owner tools with platform audit scope and denies tenant admins",async()=>{
  vi.stubEnv("PLATFORM_OWNER_USER_IDS",String(ids.get(A)));
  const ownerRouter=(await import("./routers/platformContent")).platformContentRouter;
  await expect(ownerRouter.createCaller(context(B)).proofread({text:"Test",language:"en-US"})).rejects.toMatchObject({code:"FORBIDDEN"});

  // Mount under the real namespace so navigationProcedure sees the full path.
  const { router: mount } = await import("./_core/trpc");
  const api=mount({ modules:(await import("./routers/modules")).modulesRouter });
  const platform=context(A,"admin","platform");
  await expect(api.createCaller(context(A)).modules.current()).rejects.toMatchObject({code:"FORBIDDEN"});
  const modules=api.createCaller(platform).modules;
  const current=await modules.current();
  expect(current.access.isPlatformOwner).toBe(true);expect(current.access.shell).toBe("PLATFORM_OWNER");
  for(const route of ["/admin/platform","/admin/tenants","/settings/ai-providers","/command","/admin/platform-monitor","/admin/platform/content"])
    expect((await modules.canAccessRoute({route})).allowed,route).toBe(true);
  const wrong=await modules.canAccessRoute({route:"/sectors/ai"});
  expect(wrong.allowed).toBe(false);expect(wrong.redirectTo).toBe("/admin/platform/content");
  const tenantAccess=await api.createCaller(context(B)).modules.canAccessRoute({route:"/sectors/ai"});
  expect(tenantAccess.allowed).toBe(true);expect(tenantAccess.redirectTo).toBeUndefined();
  const caller=ownerRouter.createCaller(platform);
  const text=await caller.proofread({text:"This are a test.",language:"en-US"});
  const fixtures=live?JSON.parse(readFileSync("/opt/hrb-stack/selfhosted-tools/fixtures.json","utf8")):{image:"YWJjZA==",video:"YWJjZA=="};
  const image=await caller.prepareMedia({kind:"image",data:fixtures.image,width:1080,height:1080});
  const video=await caller.prepareMedia({kind:"video",data:fixtures.video,width:1080,height:1080});
  expect(text.matches.length).toBeGreaterThan(0);
  if(live){expect(Buffer.from(image.data,"base64").toString("ascii",8,12)).toBe("WEBP");expect(Buffer.from(video.data,"base64").toString("ascii",4,8)).toBe("ftyp");}
  const audit=await db.execute(sql`SELECT tenant_id FROM audit_trail WHERE entity_id IN (${text.correlationId},${image.correlationId},${video.correlationId})`);
  expect(audit.rows).toHaveLength(3);expect(audit.rows.every(r=>r.tenant_id==="platform")).toBe(true);
  vi.unstubAllEnvs();
 },60000);

});
