import { describe, expect, it, vi } from "vitest";
vi.mock("./operationsSnapshot", () => ({ operationsSnapshot: vi.fn() }));
import { businessRoomReport, riyadhBusinessDate } from "./businessRoomReport";
import type { EnterpriseAccessContext } from "../auth/enterpriseAccess";

const access = (modules: string[], permissions = modules): EnterpriseAccessContext => ({tenantId:"tenant-a", enabledModules:modules as never, permissions});
const now = new Date("2026-10-08T21:30:00Z");
const metric = (key: string, value: number | null = 4) => ({ key, label:key, value, path:"/inventory", source:"synthetic_table", state:value === null ? "UNAVAILABLE" as const : "READY" as const });
const operations = (metrics: ReturnType<typeof metric>[] = [], tenantId="tenant-a") => vi.fn().mockResolvedValue({ tenantId, organizationId:tenantId, metrics, refreshedAt:now.toISOString(), timezone:"Asia/Riyadh" });
const ledger = () => vi.fn().mockResolvedValue({ dateFrom:"2026-10-09",dateTo:"2026-10-09",revenue:1000,expenses:700,netProfit:300,lines:[{id:1,code:"4000",type:"revenue",amount:"1000"}] });

describe("business room evidence and authority", () => {
 it("uses the Saudi business day at the UTC boundary",()=>expect(riyadhBusinessDate(now)).toBe("2026-10-09"));
 it("uses only posted totals without relabeling them operating profit or cash",async()=>{
  const r=await businessRoomReport(access(["accounting"]),ledger(),now,operations());
  expect(r.finance.postedResult).toBe(300);
  expect(r.finance.state).toBe("PROVISIONAL");
  expect(r.keyIndicators.every(k=>k.value===null)).toBe(true);
  expect(r.closedDay).toBe(false); expect(r.sealedSnapshot).toBe(false);expect(r.execution).toBe("NOT_PERFORMED");
 });
 it.each([access([]),access(["accounting"],[])])("does not query or expose finance without both grants",async a=>{
  const l=ledger(); const r=await businessRoomReport(a,l,now,operations([metric("invoices")]));
  expect(l).not.toHaveBeenCalled();expect(r.finance.state).toBe("RESTRICTED");expect(r.keyIndicators).toEqual([]);
  expect(r.sections[0].metrics).toEqual([]);
 });
 it("preserves unknown when ledger reading fails",async()=>{
  const r=await businessRoomReport(access(["accounting"]),vi.fn().mockRejectedValue(new Error("offline")),now,operations());
  expect(r.finance.state).toBe("UNAVAILABLE");expect(r.finance.postedResult).toBeNull();
 });
 it("does not claim zero profit for an empty ledger",async()=>{
  const l=ledger();l.mockResolvedValue({dateFrom:"2026-10-09",dateTo:"2026-10-09",revenue:0,expenses:0,netProfit:0,lines:[]});
  const r=await businessRoomReport(access(["accounting"]),l,now,operations());expect(r.finance.state).toBe("EMPTY");expect(r.finance.postedResult).toBeNull();
 });
 it.each([{netProfit:NaN},{netProfit:500},{dateFrom:"2026-10-08"}])("rejects invalid amounts, reconciliation or periods",async override=>{
  const l=ledger();const base=await l();l.mockResolvedValue({...base,...override});
  const r=await businessRoomReport(access(["accounting"]),l,now,operations());expect(r.finance.state).toBe("UNAVAILABLE");
 });
 it("rejects an operational snapshot from a different tenant",async()=>{
  const l=ledger();await expect(businessRoomReport(access(["accounting"]),l,now,operations([],"tenant-b"))).rejects.toThrow("REPORT_TENANT_MISMATCH");expect(l).not.toHaveBeenCalled();
 });
 it("hides HR and mixed-module alert aggregates from an inventory viewer",async()=>{
  const r=await businessRoomReport(access(["inventory","alerts"]),ledger(),now,operations([metric("products"),metric("employees"),metric("alerts")]));
  expect(r.sections.flatMap(s=>s.metrics).map(m=>m.key)).toEqual(["products"]);
 });
 it("keeps an unavailable inventory reading null and cites the source",async()=>{
  const r=await businessRoomReport(access(["inventory"]),ledger(),now,operations([metric("products",null)]));
  expect(r.sections[1].metrics[0].value).toBeNull();expect(r.sections[1].metrics[0].state).toBe("UNAVAILABLE");
  expect(r.sources[0].reference).toBe("operationsSnapshot");
 });
});