import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { previewBankSandboxPage as preview } from "./leanBankSandbox";
const grant = {
  environment:"sandbox", synthetic:true, tenantId:"demo-a", permission:"transactions", transactionsReady:true,
  expiresAt:Date.now()+300000, entityId:"550e8400-e29b-41d4-a716-446655440000",
  accountId:"7c8a9f12-3456-4abc-b123-9876543210ab", token:"mock-only", start:"2026-10-01", end:"2026-12-31",
} as const;
const query = {tenantId:grant.tenantId, start:"2026-12-01", end:"2026-12-31", page:0};
const row = {transaction_id:"x", account_id:grant.accountId, entity_id:grant.entityId,
  credit_debit_indicator:"DEBIT", transaction_mutability:"MUTABLE", transaction_information:"never echo"};
const page = {number:0,size:50,total_elements:1,total_pages:1};
const data = {type:"transactions", transactions:[row], page};
const req = vi.fn();
beforeEach(() => {
  vi.stubEnv("NODE_ENV","test"); vi.stubEnv("HRB_APP_SCOPE","business"); vi.stubGlobal("fetch",req);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); req.mockReset(); });
it("requests only the agreed sandbox account and returns aggregate counts",async()=>{
  req.mockResolvedValue(Response.json({status:"OK",data}));
  expect(await preview(grant,query)).toEqual({status:"SANDBOX_PREVIEW",debits:1,credits:0,mutable:1,nextPage:null});
  const [url, options] = req.mock.calls[0];
  expect(url.href).toBe("https://sandbox.sa.leantech.me/data/v2/accounts/"+grant.accountId+
    "/transactions?entity_id="+grant.entityId+"&start_date=2026-12-01&end_date=2026-12-31&size=50&page=0");
  expect(options).toMatchObject({method:"GET",redirect:"error",headers:{Authorization:"Bearer mock-only"}});
});
it("keeps the next page explicit",async()=>{
  req.mockResolvedValue(Response.json({status:"OK",data:{...data,
    transactions:Array.from({length:50},(_,i)=>({...row,transaction_id:String(i)})),
    page:{...page,total_elements:51,total_pages:2}}}));
  expect(await preview(grant,query)).toMatchObject({status:"SANDBOX_PREVIEW",nextPage:1});
});
it("blocks production and other scopes",async()=>{
  vi.stubEnv("HRB_APP_SCOPE","office"); expect((await preview(grant,query)).status).toBe("DISABLED");
  vi.stubEnv("HRB_APP_SCOPE","business"); vi.stubEnv("NODE_ENV","production");
  expect((await preview(grant,query)).status).toBe("DISABLED"); expect(req).not.toHaveBeenCalled();
});
it("rejects expired, missing, mismatched and excessive grants",async()=>{
  expect((await preview({...grant,expiresAt:1},query)).status).toBe("DENIED");
  expect((await preview({...grant,token:""},query)).status).toBe("DENIED");
  for(const overrides of [{tenantId:"demo-b"},{start:"2026-09-30"},{end:"2027-01-01"},{page:-1},{start:"2026-11-31"}]) {
    expect((await preview(grant,{...query,...overrides})).status).toBe("DENIED");
  }
  expect(req).not.toHaveBeenCalled();
});
it.each([{...data,transactions:[{...row,account_id:grant.entityId}]},
         {...data,transactions:[{...row,entity_id:grant.accountId}]},
         {...data,page:{...page,number:1}},{...data,transactions:[row,row],page:{...page,total_elements:2}}])
  ("rejects mixed, duplicate or inconsistent pages %#",async bad=>{
    req.mockResolvedValue(Response.json({status:"OK",data:bad}));
    expect((await preview(grant,query)).status).toBe("INVALID_RESPONSE");
  });
it("does not count failed data or retry an error",async()=>{
  req.mockResolvedValueOnce(Response.json({status:"FAILED",data})).mockRejectedValueOnce(Error("private"));
  expect((await preview(grant,query)).status).toBe("INVALID_RESPONSE");
  expect(await preview(grant,query)).toEqual({status:"UNAVAILABLE"});
  expect(req).toHaveBeenCalledTimes(2);
});
