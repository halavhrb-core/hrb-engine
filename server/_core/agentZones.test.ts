import { afterEach, describe, expect, it, vi } from "vitest";
import { validateZones, ZONES, zoneOf } from "./agentZones";
import { listPrivateSourceBoundAgents, routePrivateAgent, answerFromPrivateSources } from "./sourceBoundAgents";
import { inspectShowcaseMcp } from "./showcaseMcp";
import { missionCatalog } from "./agentMissions";

afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals()});
describe("agent permissions",()=>{
  it("pins 31 distinct principals and prevents registry drift",()=>{
    const a = listPrivateSourceBoundAgents();
    expect(a).toHaveLength(31);
    expect(Object.values(ZONES).map(v=>v.length)).toEqual([22,6,3]);
    expect(()=>validateZones(a.map(x=>x.id==="market-research"?{...x, zone:"showcase"}:x))).toThrow();
    expect(()=>validateZones([...a.slice(1),a[1]])).toThrow();
    expect(()=>zoneOf("__proto__")).toThrow();
  });
  it.each([
    ["إلياس","coordinator","control"],
    ["الياس، رتّب الأولويات","coordinator","control"],
    ["يا إِلْيَاس، لخّص قرارات اليوم","coordinator","control"],
    ["وكيل المالك","coordinator","control"],
    ["المفاوض الشخصي","coordinator","control"],
    ["إلياس، فحص الموصلات","integrations","control"],
    ["إلياس، مراجعة وثائق هوية","saudi-compliance","sovereign"],
    ["رصد أسعار الجملة في حراج","market-research","control"],
    ["رصد السوق السعودي لمكتبة الخدمات المكتبية","market-research","control"],
    ["متابعة الأوامر الملكية","market-research","control"],
    ["فحص الموصلات","integrations","control"],
    ["المحرك الذكي","coordinator","control"],
    ["سياق العميل","tenant-context","sovereign"],
    ["مقايسة فروقات الفواتير والمشتريات","inventory","sovereign"],
    ["مكتبة الخدمات المكتبية","showcase-hosting","showcase"],
    ["تجهيز حملة إعلانات","showcase-publishing","showcase"],
    ["رفع وثائق هوية في موقع تسويقي","saudi-compliance","sovereign"],
  ])("routes %s locally",(q,id,zone)=>expect(routePrivateAgent(q)).toMatchObject({id,zone}));
  it("uses one private coordinator identity without elevating its mission or changing its evidence",()=>{
    const name = "إلياس — مدير وكلاء المالك ومفاوضه الشخصي";
    const coordinator = routePrivateAgent("إلياس");
    expect(coordinator).toMatchObject({
      id: "coordinator", name_ar: name, private_owner_only: true, isolation: "NO_SHARED_MEMORY",
      source_tags: ["mission-coordinator"], responsibilities: ["coordinator", "dispatch"],
    });
    expect(listPrivateSourceBoundAgents().filter(agent=>agent.name_ar===name)).toHaveLength(1);
    expect(missionCatalog().find(m=>m.agentId==="coordinator")).toMatchObject({
      title: name, executionMode: "SOURCE_AUDIT_ONLY", modelBinding: "UNVERIFIED", scheduling: "NOT_STARTED",
    });
    expect(answerFromPrivateSources("إلياس، DATABASE_URL")).toMatchObject({
      agent_id: "coordinator", status: "REFUSED_NO_VERIFIED_SOURCE", evidence: [],
    });
    expect(answerFromPrivateSources("الياس", "tenant-context").agent_id).toBe("tenant-context");
  });
  it("separates approved public source evidence from private code and credentials",()=>{
    expect(answerFromPrivateSources("أسعار الجملة","market-research").evidence.map(x=>x.source_path)).toEqual(["config/market-sources.json"]);
    for (const a of listPrivateSourceBoundAgents()){
      for(const q of ["DATABASE_URL","redis_url","postgresql://private"]) expect(answerFromPrivateSources(q,a.id).evidence).toEqual([]);
    }
    for(const id of ZONES.showcase){
      expect(answerFromPrivateSources("admin customer",""+id).evidence.every(x=>["shared/office-services.mjs","client/src/index.css"].includes(x.source_path))).toBe(true);
    }
  });
  it("denies every non-advertising principal and refuses database-bearing processes before network", async()=>{
    vi.stubEnv("HRB_RUNTIME_ZONE","showcase");
    const net = vi.fn(); vi.stubGlobal("fetch",net);
    for(const id of [...ZONES.sovereign,...ZONES.control,"homepage","showcase-publishing"]) {
      await expect(inspectShowcaseMcp(id,"office-library","cpanel")).rejects.toThrow("SHOWCASE_ROLE_DENIED");
    }
    vi.stubEnv("DATABASE_URL","never-forward");
    await expect(inspectShowcaseMcp("showcase-hosting","office-library","cpanel")).rejects.toThrow("PRIVATE_ENV");
    expect(net).not.toHaveBeenCalled();
  });
  it("checks a simulated full session and does not copy tokens, session IDs or tool names into receipts", async()=>{
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("HRB_RUNTIME_ZONE","showcase"); vi.stubEnv("HRB_CPANEL_MCP_TOKEN","fake-token");
    const calls:string[]=[];
    vi.stubGlobal("fetch",async(url:string,opts:RequestInit)=>{
      expect(url).toBe("https://business150.web-hosting.com/mcp");
      expect(opts.redirect).toBe("error");
      const request=JSON.parse(String(opts.body));
      const hdr = new Headers(opts.headers);
      expect(hdr.get("authorization")).toBe("Bearer fake-token");
      calls.push(request.method);
      if(request.id===1)return Response.json({jsonrpc:"2.0",id:1,result:{protocolVersion:"2025-06-18",capabilities:{tools:{}}}},{headers:{"mcp-session-id":"private-session"}});
      expect(hdr.get("mcp-session-id")).toBe("private-session");
      if(request.id===2)return new Response('data: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"private-tool","inputSchema":{"type":"object"}}]}}\n\n',{headers:{"Content-Type":"text/event-stream"}});
      return new Response(null,{status:202});
    });
    const r=await inspectShowcaseMcp("showcase-hosting","office-library","cpanel");
    expect(r.status).toBe("MCP_LIST_VERIFIED");
    expect(JSON.stringify(r)).not.toMatch(/fake-token|private-/);
    expect(calls).toEqual(["initialize","notifications/initialized","tools/list"]);
  });
  it("never falls back to other credentials on 401", async()=>{
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("HRB_RUNTIME_ZONE","showcase");
    const net=vi.fn(async()=>new Response("do not log",{status:401,headers:{"WWW-Authenticate":"Bearer"}}));
    vi.stubGlobal("fetch",net);
    const receipt=await inspectShowcaseMcp("showcase-publishing","advertising","cpanel");
    expect(receipt.status).toBe("AUTH_REQUIRED");
    expect(net).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(receipt)).not.toContain("do not log");
  });
});
