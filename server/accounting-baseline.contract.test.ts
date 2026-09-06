import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const root=resolve(import.meta.dirname,"..");
const source=readFileSync(resolve(root,"server/routers/accountingBaseline.ts"),"utf8");
const registry=readFileSync(resolve(root,"server/routers.ts"),"utf8");
describe("accounting baseline authority",()=>{
 it("mounts canonical router",()=>{expect(registry).toContain('import { accountingBaselineRouter } from "./routers/accountingBaseline";');expect(registry).toContain("accountingBaseline: accountingBaselineRouter");});
 it("derives AR from tenant-scoped invoice/payment evidence",()=>{expect(source).toContain("FROM invoices i");expect(source).toContain("FROM payments p");expect(source).toContain("p.payment_status='PAID'");expect(source).toContain("i.tenant_id=${tenantId}");expect(source).toContain("p.tenant_id=${tenantId}");expect(source).toContain("reference_number");});
 it("derives statements only from posted ledger",()=>{expect(source.match(/je\.status='posted'/g)?.length??0).toBeGreaterThanOrEqual(4);expect(source).toContain("FROM journal_lines jl");expect(source).not.toContain("accounts.balance");});
 it("exposes baseline endpoints",()=>{for(const name of ["receivablesAging","customerSubledger","trialBalance","incomeStatement","balanceSheet"])expect(source).toContain(`${name}: accountingProcedure`);});
 it("includes unclosed current earnings in balance-sheet equity",()=>{expect(source).toContain("equityWithCurrentEarnings");expect(source).toContain("currentEarnings");});
});
