import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEnterpriseNavigation } from "../client/src/navigation/enterpriseNavigation";
import { MODULE_CODES } from "../shared/enterprise-modules";
import { platformOwnerContentDestination } from "../shared/platform-owner-routes";
import { checkRouteAccess } from "./auth/rbac";
const local=vi.hoisted(()=>({proofread:vi.fn(),media:vi.fn()}));
vi.mock("./services/localContentTools",async importOriginal=>({
  ...await importOriginal<typeof import("./services/localContentTools")>(),
  proofreadLocal:local.proofread,prepareMediaLocal:local.media,
}));
import { platformContentRouter } from "./routers/platformContent";
const context=(id=991991,role="admin",tenantId="customer-legacy")=>({user:{id,role,tenantId,status:"active"}}) as never;
beforeEach(()=>{vi.stubEnv("PLATFORM_OWNER_USER_IDS","991991");vi.clearAllMocks();});
afterEach(()=>vi.unstubAllEnvs());
describe("platform owner route and content scope",()=>{
 it("admits every destination visible in the owner menu",async()=>{
  const paths=buildEnterpriseNavigation({enabledModules:MODULE_CODES,permissions:["admin","settings"],role:"admin",isPlatformOwner:true}).flatMap(g=>g.items.map(i=>i.path));
  expect(paths).toContain("/admin/platform/content");
  for(const path of paths)expect(await checkRouteAccess("admin",path,"platform",991991),path).toBe(true);
 });
 it("keeps owner tools out of tenant navigation and permissions",async()=>{
  const paths=buildEnterpriseNavigation({enabledModules:MODULE_CODES,permissions:["admin","settings"],role:"admin",isPlatformOwner:false}).flatMap(g=>g.items.map(i=>i.path));
  expect(paths).not.toContain("/admin/platform/content");
  expect(await checkRouteAccess("admin","/admin/platform/content","customer",991992)).toBe(false);
 });
 it("replaces only the mistaken exact AI link while retaining tenant isolation",async()=>{
  for(const path of ["/sectors/ai","/sectors/ai/","/sectors/ai?draft=1"])
   expect(platformOwnerContentDestination(path)).toBe("/admin/platform/content");
  expect(platformOwnerContentDestination("/sectors/ai/providers")).toBeUndefined();
  expect(platformOwnerContentDestination("/retail/pos")).toBeUndefined();
  expect(await checkRouteAccess("admin","/sectors/ai","platform",991991)).toBe(false);
  expect(await checkRouteAccess("admin","/retail/pos","platform",991991)).toBe(false);
 });
 it("uses platform scope even if the stored owner carries a historical customer association",async()=>{
  local.proofread.mockResolvedValue({language:"ar",matches:[],correlationId:"test"});
  await platformContentRouter.createCaller(context()).proofread({text:"تجربة",language:"ar"});
  expect(local.proofread).toHaveBeenCalledWith({tenantId:"platform",user:expect.objectContaining({id:991991})},{text:"تجربة",language:"ar"});
  local.media.mockResolvedValue({mime:"image/webp",data:"YWJjZA==",correlationId:"test"});
  await platformContentRouter.createCaller(context()).prepareMedia({kind:"image",data:"YWJjZA==",width:1080,height:1080});
  expect(local.media.mock.calls[0][0].tenantId).toBe("platform");
 });
 it("rejects anonymous, tenant administrators, non-admin owners and scope injection before processing",async()=>{
  for(const ctx of [{user:null},context(991992),context(991991,"user")])
   await expect(platformContentRouter.createCaller(ctx as never).proofread({text:"Test",language:"en-US"})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(platformContentRouter.createCaller(context()).proofread({text:"Test",language:"en-US",tenantId:"customer"} as never)).rejects.toMatchObject({code:"BAD_REQUEST"});
  expect(local.proofread).not.toHaveBeenCalled();expect(local.media).not.toHaveBeenCalled();
 });
});
