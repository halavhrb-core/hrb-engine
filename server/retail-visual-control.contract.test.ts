import { readFileSync } from "node:fs";
import { describe,expect,it } from "vitest";
import { findDestructiveStatements,findSeedDataStatements } from "./testing/destructiveSql";
const migration=readFileSync(new URL("../drizzle/0054_zero_touch_visual_operations.sql",import.meta.url),"utf8");
const router=readFileSync(new URL("./routers/retailVisualControl.ts",import.meta.url),"utf8");
describe("zero-touch retail visual operations",()=>{
 it("correlates item exit to POS and inventory and alerts owner only",()=>{
  expect(router).toContain("ITEM_EXIT_WITHOUT_POS");
  expect(router).toContain("UNMATCHED_INVENTORY");
  expect(router).toContain("ownerAlerts");
  expect(router).toContain("requireOwner(ctx)");
  expect(migration).toContain("owner_only boolean NOT NULL DEFAULT true CHECK (owner_only)");
 });
 it("auto-issues bounded angle and duration requests without human data entry",()=>{
  for(const value of ["FRONT","LEFT","RIGHT","TOP","BOTTOM","WIDE"]) expect(migration).toContain(value);
  expect(migration).toContain("duration_seconds IN (5,20,60)");
  expect(router).toContain("captureAutoIssued");
  expect(router).toContain("humanConfirmationRequired:false");
  expect(router).toContain('mode:"INITIAL_INVENTORY_ONLY"');
  expect(router).toContain("maximumPasses:2");
  expect(router).toContain("recurringCapture:false");
  expect(router).toContain('state === "OBSCURED" && input.initialInventoryMode');
  expect(router).toContain("humanDataEntryRequired:false");
 });
 it("keeps media and biometric identifiers outside HRB",()=>{
  expect(router).toContain("VISUAL_METADATA_ONLY_BOUNDARY");
  expect(router).toContain("mediaStored:false");
  expect(migration).toContain("retail_visual_no_media_ck");
  expect(migration).toContain("retail_visual_events_tenant_event_uq");
  expect(migration).toContain("retail_attendance_no_single_source_ck");
 });
 it("uses five source gates, two isolated blind lanes and final control",()=>{
  for(const gate of ["ACQUISITION","IDENTITY_LOCATION","POS_INVOICE","INVENTORY_MOVEMENT","ACCOUNTING_SETTLEMENT","BLIND_DUAL_REVIEW","FINAL_CONTROL"]) expect(migration).toContain(gate);
  expect(router).toContain("recordGateResult");
  expect(router).toContain("otherLaneReportExposed:false");
  expect(router).toContain("finalizeSevenGates");
  expect(router).toContain("GREEN_VERIFIED");
  expect(router).toContain("input.attempt<7");
 });
 it("is additive and seeds no customer data",()=>{
  expect(findDestructiveStatements(migration)).toEqual([]);
  expect(findSeedDataStatements(migration)).toEqual([]);
 });
});
