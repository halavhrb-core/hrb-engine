import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";
import { FABRIC_SERVICES } from "../../shared/integration-fabric";

const databaseUrl=process.env.DATABASE_URL??"";
const d=databaseUrl.startsWith("postgres")?describe:describe.skip;
const suffix=randomUUID().slice(0,8);
const A="fabric-"+suffix+"-a",B="fabric-"+suffix+"-b",C="fabric-"+suffix+"-limited";
let db:Awaited<ReturnType<typeof import("../db").getDb>>;
const ctx=(tenantId:string,role="admin")=>({user:{id:17170,openId:"fabric-operator-"+tenantId,email:"fabric-"+tenantId+"@acceptance.invalid",name:"Synthetic operator",role,tenantId,status:"active"} as User});
async function caller(tenantId=A,role="admin") { return (await import("./integrations")).integrationsRouter.createCaller(ctx(tenantId,role) as never); }
d("dual-path metadata — real isolated PostgreSQL",()=>{
  beforeAll(async()=>{
    if(!/test|ci|acceptance/i.test(new URL(databaseUrl).pathname))throw new Error("DISPOSABLE_TEST_DATABASE_REQUIRED");
    db=await (await import("../db")).getDb();if(!db)throw new Error("DATABASE_UNAVAILABLE");
    for(const tenantId of [A,B,C]) {
      const enabled=tenantId===C?["integrations"]:["integrations","accounting","retail","crm","monitoring","logistics","inventory","settings"];
      await db.execute(sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${tenantId},'Fabric synthetic fixture','full_platform',true,${JSON.stringify({enterprise:{enabledModules:enabled},preserveMarker:"original"})}::jsonb)`);
    }
  });
  for(const service of FABRIC_SERVICES) {
    it(service.id+" persists existing, hybrid and native paths without replacing the provider",async()=>{
      const c=await caller();
      const one=await c.selectServicePath({serviceId:service.id,path:"LINK_EXISTING",providerIntegrationId:service.providerIds[0],completeWithHrb:false,expectedRevision:0,idempotencyKey:randomUUID()});
      expect(one.executionPath).toBe("LINK_EXISTING");
      const two=await c.selectServicePath({serviceId:service.id,path:"LINK_EXISTING",providerIntegrationId:service.providerIds[0],completeWithHrb:true,expectedRevision:one.revision,idempotencyKey:randomUUID()});
      expect(two.executionPath).toBe("HYBRID");
      const three=await c.selectServicePath({serviceId:service.id,path:"HRB_NATIVE",providerIntegrationId:null,completeWithHrb:false,expectedRevision:two.revision,idempotencyKey:randomUUID()});
      expect(three.executionPath).toBe("HRB_NATIVE");expect(three.revision).toBe(3);
      const center=await c.serviceCenter();
      expect(center.find(x=>x.id===service.id)?.receipt).toEqual(three);
      expect(center.find(x=>x.id===service.id)?.state).toBe("configured");
      expect(center.find(x=>x.id===service.id)?.operationalAcceptance).toBe("UNVERIFIED");
    });
  }
  it("eight concurrent retries persist one original receipt and one audit event",async()=>{
    const c=await caller(B),idempotencyKey=randomUUID();
    const input={serviceId:"commerce" as const,path:"LINK_EXISTING" as const,providerIntegrationId:"salla",completeWithHrb:false,expectedRevision:0,idempotencyKey};
    const replies=await Promise.all(Array.from({length:8},()=>c.selectServicePath(input)));
    for(const reply of replies)expect(reply).toEqual(replies[0]);
    const audit=await db!.execute(sql`SELECT count(*)::int AS count FROM audit_trail WHERE tenant_id=${B} AND action='SERVICE_EXECUTION_PATH_SELECTED'`);
    expect(audit.rows[0]).toMatchObject({count:1});
    await expect(c.selectServicePath({...input,providerIntegrationId:"zid"})).rejects.toMatchObject({code:"CONFLICT"});
  });
  it("does not let delayed replay overwrite a newer choice",async()=>{
    const c=await caller(B);
    const old={serviceId:"fleet" as const,path:"LINK_EXISTING" as const,providerIntegrationId:"gps",completeWithHrb:false,expectedRevision:0,idempotencyKey:randomUUID()};
    const one=await c.selectServicePath(old);
    const two=await c.selectServicePath({serviceId:"fleet",path:"HRB_NATIVE",providerIntegrationId:null,completeWithHrb:false,expectedRevision:1,idempotencyKey:randomUUID()});
    expect(await c.selectServicePath(old)).toEqual(one);
    expect((await c.serviceCenter()).find(s=>s.id==="fleet")?.receipt).toEqual(two);
  });
  it("isolates other tenants, preserves unrelated settings, and never exposes credentials",async()=>{
    const a=await caller(A),b=await caller(B);
    expect((await a.serviceCenter()).find(s=>s.id==="commerce")?.receipt?.executionPath).toBe("HRB_NATIVE");
    expect((await b.serviceCenter()).find(s=>s.id==="commerce")?.receipt?.providerIntegrationId).toBe("salla");
    await db!.execute(sql`INSERT INTO integration_registry(tenant_id,name,integration_type,status,config,is_enabled) VALUES(${B},'Salla fixture','salla','AUTH_VERIFIED','{"encryptedCredential":"fixture-private-marker"}'::jsonb,false)`);
    const center=await b.serviceCenter();expect(JSON.stringify(center)).not.toContain("fixture-private-marker");
    expect(center.find(s=>s.id==="commerce")?.state).toBe("action_required");
    expect(center.find(s=>s.id==="commerce")?.detectedProviderIntegrationId).toBe("salla");
    const settings=await db!.execute(sql`SELECT settings->>'preserveMarker' AS marker FROM tenants WHERE id=${A}`);
    expect(settings.rows[0]).toMatchObject({marker:"original"});
  });
  it("rejects stale revisions and unprivileged users without changing business data or access",async()=>{
    const c=await caller(B);
    await expect(c.selectServicePath({serviceId:"commerce",path:"LINK_EXISTING",providerIntegrationId:"salla",completeWithHrb:false,expectedRevision:0,idempotencyKey:randomUUID()})).rejects.toMatchObject({code:"CONFLICT"});
    await expect((await caller(B,"user")).selectServicePath({serviceId:"vision",path:"LINK_EXISTING",providerIntegrationId:"hik_connect",completeWithHrb:false,expectedRevision:0,idempotencyKey:randomUUID()})).rejects.toThrow();
    await expect((await caller(C)).selectServicePath({serviceId:"fleet",path:"HRB_NATIVE",providerIntegrationId:null,completeWithHrb:false,expectedRevision:0,idempotencyKey:randomUUID()})).rejects.toMatchObject({code:"FORBIDDEN"});
    const settings=await db!.execute(sql`SELECT settings->'integrationFabric' AS fabric FROM tenants WHERE id=${C}`);
    expect(settings.rows[0]).toMatchObject({fabric:null});
  });
});
