import { describe, expect, it } from "vitest";
import { FABRIC_SERVICES, pathSelectionSchema, deriveFabricState } from "../../shared/integration-fabric";
import { normalizeFabricObservation } from "./fabricAdapters";
const data={
  accounting:{customerRef:"customer-1",amountSar:120,currency:"SAR"},
  commerce:{customerRef:"customer-1",amountSar:120,currency:"SAR"},
  communications:{conversationRef:"conversation-1",messageRef:"message-1",direction:"INBOUND"},
  vision:{siteRef:"site-1",deviceRef:"camera-1",kind:"MOTION",evidenceHash:"a".repeat(64)},
  fleet:{vehicleRef:"vehicle-1",latitude:24.71,longitude:46.67,speedKph:35},
};
describe("dual-path canonical reference adapter contract",()=>{
  for(const service of FABRIC_SERVICES) {
    it(service.id+" maps both paths to the same business identity, preserving source evidence",()=>{
      const raw={serviceId:service.id,eventRef:"event-1",canonicalRef:"record-1",occurredAt:"2026-10-12T20:00:00Z",data:data[service.id]};
      const native=normalizeFabricObservation("tenant-a",raw,{tenantId:"tenant-a",serviceId:service.id,providerId:"hrb",sourceProofHash:"b".repeat(64)});
      const external=normalizeFabricObservation("tenant-a",raw,{tenantId:"tenant-a",serviceId:service.id,providerId:service.providerIds[0],sourceProofHash:"c".repeat(64)});
      expect(native.entityIdentity).toBe(external.entityIdentity);
      expect(native.data).toEqual(external.data);expect(native.eventType).toBe(service.canonicalEvent);
      expect(native.eventIdentity).not.toBe(external.eventIdentity);
      expect(normalizeFabricObservation("tenant-a",raw,{tenantId:"tenant-a",serviceId:service.id,providerId:"hrb",sourceProofHash:"b".repeat(64)})).toEqual(native);
      expect(()=>normalizeFabricObservation("tenant-b",raw,{tenantId:"tenant-a",serviceId:service.id,providerId:"hrb",sourceProofHash:"b".repeat(64)})).toThrow("SOURCE_SCOPE");
    });
  }
  it("refuses arbitrary payload fields and a vendor from another service",()=>{
    const raw={serviceId:"fleet",eventRef:"event-1",canonicalRef:"vehicle-1",occurredAt:"2026-10-12T20:00:00Z",data:data.fleet};
    expect(()=>normalizeFabricObservation("a",{...raw,accessToken:"private"},{tenantId:"a",serviceId:"fleet",providerId:"gps",sourceProofHash:"a".repeat(64)})).toThrow();
    expect(()=>normalizeFabricObservation("a",raw,{tenantId:"a",serviceId:"fleet",providerId:"salla",sourceProofHash:"a".repeat(64)})).toThrow("PROVIDER_SERVICE");
  });
  it("does not let a path selection include credentials or invent a provider",()=>{
    const base={serviceId:"commerce",path:"LINK_EXISTING",providerIntegrationId:"salla",completeWithHrb:true,expectedRevision:0,idempotencyKey:"b9e87663-929e-4fd2-ac53-f3d591693f00"};
    expect(pathSelectionSchema.safeParse(base).success).toBe(true);
    expect(pathSelectionSchema.safeParse({...base,secret:"x"}).success).toBe(false);
    expect(pathSelectionSchema.safeParse({...base,providerIntegrationId:"gps"}).success).toBe(false);
    expect(pathSelectionSchema.safeParse({...base,path:"HRB_NATIVE"}).success).toBe(false);
  });
  it("refuses healthy/syncing claims from configuration and expires identity evidence",()=>{
    const receipt={serviceId:"commerce" as const,executionPath:"LINK_EXISTING" as const,providerIntegrationId:"salla",revision:1,selectedAt:"2026-10-12T20:00:00Z"};
    const now=Date.parse("2026-10-12T20:00:00Z");
    expect(deriveFabricState(receipt,{status:"ACTIVE",checkedAt:new Date(now),checkResult:"OK"},now)).toBe("action_required");
    expect(deriveFabricState(receipt,{status:"AUTH_VERIFIED",checkedAt:new Date(now-1000),checkResult:"AUTH_OK_NO_SYNC"},now)).toBe("connected");
    expect(deriveFabricState(receipt,{status:"AUTH_VERIFIED",checkedAt:new Date(now-2*86400000),checkResult:"AUTH_OK_NO_SYNC"},now)).toBe("action_required");
    expect(deriveFabricState(receipt,{status:"AUTH_VERIFIED",checkedAt:new Date(now+1000),checkResult:"AUTH_OK_NO_SYNC"},now)).toBe("action_required");
  });
});
