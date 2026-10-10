import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const audit=vi.hoisted(()=>vi.fn(async(event:Record<string,unknown>)=>undefined));
vi.mock("./auth/auditRecorder",()=>({recordAuditEvent:audit}));
import { proofreadLocal, prepareMediaLocal, proofreadInput } from "./services/localContentTools";
const A={tenantId:"a",user:{id:1}},B={tenantId:"b",user:{id:2}};
const response=(language="en-US")=>new Response(JSON.stringify({language:{code:language},matches:[{message:"Agreement",offset:0,length:4,replacements:[{value:"This"}]}]}));
describe("local content adapters",()=>{
 beforeEach(()=>{audit.mockClear();vi.stubGlobal("fetch",vi.fn(async()=>response()));});
 afterEach(()=>vi.unstubAllGlobals());
 it("sends exact text to fixed loopback endpoint and audits only digest under authenticated tenant",async()=>{
  const result=await proofreadLocal(A,{text:"This are a test.",language:"en-US"});
  expect(result.matches).toHaveLength(1);
  const [url,options]=vi.mocked(fetch).mock.calls[0];expect(url).toBe("http://127.0.0.1:18010/v2/check");
  expect(String(options!.body)).toContain("text=This+are+a+test.");
  expect(audit.mock.calls[0][0]).toMatchObject({tenantId:"a",userId:1});
  expect(JSON.stringify(audit.mock.calls)).not.toContain("This are a test.");
 });
 it("rejects malformed offsets and service errors without success audit",async()=>{
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({language:{code:"en-US"},matches:[{message:"x",offset:900,length:4,replacements:[]}]})));
  await expect(proofreadLocal(A,{text:"Text",language:"en-US"})).rejects.toMatchObject({code:"BAD_GATEWAY"});
  vi.mocked(fetch).mockResolvedValueOnce(new Response("private diagnostic",{status:503}));
  await expect(proofreadLocal(A,{text:"Text",language:"en-US"})).rejects.toMatchObject({code:"BAD_GATEWAY"});
  expect(audit).not.toHaveBeenCalled();
 });
 it("does not trim input or allow callers to supply a tenant or server URL",()=>{
  expect(proofreadInput.parse({text:"  text ",language:"ar"}).text).toBe("  text ");
  expect(()=>proofreadInput.parse({text:"x",language:"ar",tenantId:"b"})).toThrow();
  expect(()=>proofreadInput.parse({text:"x",language:"ar",url:"http://external"})).toThrow();
 });
 it("does not share returned text or audit identity across tenants",async()=>{
  vi.mocked(fetch).mockResolvedValueOnce(response("ar")).mockResolvedValueOnce(response("en-US"));
  await proofreadLocal(A,{text:"نص تجريبي",language:"ar"});await proofreadLocal(B,{text:"This are",language:"en-US"});
  expect(audit.mock.calls.map(c=>c[0].tenantId)).toEqual(["a","b"]);
 });
 it("bounds per-tenant parallel work and releases capacity after failures",async()=>{
  let release!:()=>void;const blocked=new Promise<void>(r=>{release=r});
  vi.mocked(fetch).mockImplementation(async()=>{await blocked;return response()});
  const first=proofreadLocal(A,{text:"Text",language:"en-US"}),second=proofreadLocal(A,{text:"Text",language:"en-US"});
  await expect(proofreadLocal(A,{text:"Text",language:"en-US"})).rejects.toMatchObject({code:"TOO_MANY_REQUESTS"});
  release();await Promise.all([first,second]);await expect(proofreadLocal(A,{text:"Text",language:"en-US"})).resolves.toHaveProperty("correlationId");
 });
 it("normalizes supplied media through fixed worker and rejects oversized or invalid encodings",async()=>{
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({mime:"image/webp",data:"YWJjZA==",width:100,height:100})));
  const result=await prepareMediaLocal(A,{kind:"image",data:"YWJjZA==",width:1080,height:1080});
  expect(result.mime).toBe("image/webp");expect(vi.mocked(fetch).mock.calls[0][0]).toBe("http://127.0.0.1:18120/v1/image");
  await expect(prepareMediaLocal(A,{kind:"image",data:"AAAAAAA=",width:1080,height:1080})).rejects.toMatchObject({code:"BAD_GATEWAY"});
  await expect(prepareMediaLocal(A,{kind:"image",data:"a".repeat(7_000_000),width:1080,height:1080})).rejects.toMatchObject({code:"BAD_REQUEST"});
 });
});
