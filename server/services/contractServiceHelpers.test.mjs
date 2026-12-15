import { it } from "vitest";
import { workDeadline, validCalendar, supportTiming, deviceHeartbeat, previewOpeningBalances, parseHalalas, decimalHalalas } from "./contractServiceHelpers.mjs";
function equal(actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("expected " + JSON.stringify(expected) + " got " + JSON.stringify(actual));
}
function calendar() { return { workingDays: [0,1,2,3,4,6], startMinute: 540, endMinute: 1020, targetMinutes: 1440, holidays: [] }; }
function chart() { return [{id:1,code:"100",name:"Cash",type:"asset"},{id:2,code:"200",name:"Capital",type:"equity"},{id:3,code:"300",name:"Sales",type:"revenue"}]; }
function opening() { return [{accountCode:"100",debit:"123.45",credit:"0"},{accountCode:"200",debit:"0",credit:"123.45"}]; }
it("24 working hours skip Friday", ()=>equal(workDeadline(Date.parse("2026-12-03T06:00:00Z"),calendar()),Date.parse("2026-12-06T14:00:00Z")));
it("outside hours advances to next shift", ()=>equal(workDeadline(Date.parse("2026-12-03T15:00:00Z"),{...calendar(),targetMinutes:60}),Date.parse("2026-12-05T07:00:00Z")));
it("holiday excluded", ()=>equal(workDeadline(Date.parse("2026-12-05T06:00:00Z"),{...calendar(),targetMinutes:60,holidays:["2026-12-05"]}),Date.parse("2026-12-06T07:00:00Z")));
it("invalid holiday rejected", ()=>equal(validCalendar({...calendar(),holidays:["2026-02-30"]}),false));
it("duplicate day rejected", ()=>equal(validCalendar({...calendar(),workingDays:[1,1]}),false));
it("invalid shift rejected", ()=>equal(validCalendar({...calendar(),startMinute:1020,endMinute:540}),false));
it("partial day precise", ()=>equal(workDeadline(Date.parse("2026-12-05T13:30:00Z"),{...calendar(),targetMinutes:60}),Date.parse("2026-12-06T06:30:00Z")));
it("future case unverified", ()=>equal(supportTiming(1000000,500000,calendar()).state,"UNVERIFIED"));
it("exact due boundary", ()=>{const t=Date.parse("2026-12-05T06:00:00Z");equal(supportTiming(t,t+3600000,{...calendar(),targetMinutes:60}).state,"DUE_OR_OVERDUE");});
it("one hour notice", ()=>{const t=Date.parse("2026-12-05T06:00:00Z");equal(supportTiming(t,t,{...calendar(),targetMinutes:60}).state,"DUE_WITHIN_1H_CLOCK");});
it("device unlinked", ()=>equal(deviceHeartbeat(false,null,null,1000000,15).state,"UNLINKED"));
it("revoked beats freshness", ()=>equal(deviceHeartbeat(true,"REVOKED",1000000,1000000,15).state,"REVOKED"));
it("recent not live verified", ()=>equal(deviceHeartbeat(true,"REGISTERED",1000000,1000000,15),{state:"RECENT_HEARTBEAT",lastSeenMs:1000000,liveConnectionVerified:false}));
it("old heartbeat", ()=>equal(deviceHeartbeat(true,"REGISTERED",1000000,2000000,15).state,"STALE_HEARTBEAT"));
it("future heartbeat unverified", ()=>equal(deviceHeartbeat(true,"REGISTERED",2000000,1000000,15).state,"UNVERIFIED"));
it("opening exact match", ()=>{const r=previewOpeningBalances(opening(),chart());equal([r.valid,r.totalDebit,r.totalCredit,r.posted],[true,"123.45","123.45",false]);});
it("one halala mismatch rejected", ()=>{const x=opening();x[1].credit="123.44";equal(previewOpeningBalances(x,chart()).difference,"0.01");equal(previewOpeningBalances(x,chart()).valid,false);});
it("wrong tenant or missing account", ()=>equal(previewOpeningBalances(opening(),chart().slice(0,1)).errors[0].code,"ACCOUNT_NOT_FOUND_OR_INACTIVE"));
it("revenue opening not allowed", ()=>{const x=opening();x[1].accountCode="300";equal(previewOpeningBalances(x,chart()).errors[0].code,"NOT_BALANCE_SHEET_ACCOUNT");});
it("duplicate account", ()=>{const x=opening();x[1].accountCode="100";equal(previewOpeningBalances(x,chart()).errors[0].code,"DUPLICATE_ACCOUNT");});
it("negative or exponential invalid", ()=>{equal(parseHalalas("-1"),null);equal(parseHalalas("1e2"),null);equal(parseHalalas("1.001"),null);});
it("double sided line invalid", ()=>{const x=opening();x[0].credit="1";equal(previewOpeningBalances(x,chart()).errors[0].code,"INVALID_DEBIT_CREDIT");});
it("zero rejected", ()=>{const x=opening();x[0].debit="0";x[1].credit="0";equal(previewOpeningBalances(x,chart()).valid,false);});
it("large money exact", ()=>equal(decimalHalalas(parseHalalas("999999999999.99")),"999999999999.99"));
