import { createHash } from "node:crypto";
import { z } from "zod";
import { getFabricService, type ServiceId } from "../../shared/integration-fabric";

/** Shared mapper contract. Provider authentication and durable ingestion precede/follow it.
 * This mapper is not an OAuth client, webhook signature verifier, or business writer. */
const ref=z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/);
const common={eventRef:ref,canonicalRef:ref,occurredAt:z.string().datetime({offset:true})};
export const fabricObservationSchema=z.discriminatedUnion("serviceId",[
  z.object({...common,serviceId:z.literal("accounting"),data:z.object({customerRef:ref,amountSar:z.number().finite().nonnegative().max(1e12),currency:z.literal("SAR")}).strict()}).strict(),
  z.object({...common,serviceId:z.literal("commerce"),data:z.object({customerRef:ref,amountSar:z.number().finite().nonnegative().max(1e12),currency:z.literal("SAR")}).strict()}).strict(),
  z.object({...common,serviceId:z.literal("communications"),data:z.object({conversationRef:ref,messageRef:ref,direction:z.enum(["INBOUND","OUTBOUND"])}).strict()}).strict(),
  z.object({...common,serviceId:z.literal("vision"),data:z.object({siteRef:ref,deviceRef:ref,kind:z.enum(["MOTION","TAMPER","DOOR_OPEN","DOOR_CLOSED"]),evidenceHash:z.string().regex(/^[a-f0-9]{64}$/).nullable()}).strict()}).strict(),
  z.object({...common,serviceId:z.literal("fleet"),data:z.object({vehicleRef:ref,latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),speedKph:z.number().finite().min(0).max(350)}).strict()}).strict(),
]);
export interface FabricSourceScope {tenantId:string;serviceId:ServiceId;providerId:string;sourceProofHash:string;}
export function normalizeFabricObservation(tenantId:string, raw:unknown, scope:FabricSourceScope) {
  const observation=fabricObservationSchema.parse(raw);
  const service=getFabricService(observation.serviceId)!;
  if(!tenantId || scope.tenantId!==tenantId || scope.serviceId!==service.id)
    throw new Error("FABRIC_SOURCE_SCOPE_MISMATCH");
  if(scope.providerId!=="hrb" && !service.providerIds.includes(scope.providerId))
    throw new Error("FABRIC_PROVIDER_SERVICE_MISMATCH");
  if(!/^[a-f0-9]{64}$/.test(scope.sourceProofHash)) throw new Error("FABRIC_SOURCE_PROOF_REFERENCE_REQUIRED");
  // Business identity does not depend on vendor. Provenance and event replay do.
  const entityIdentity=createHash("sha256").update(JSON.stringify([tenantId,service.id,observation.canonicalRef])).digest("hex");
  const eventIdentity=createHash("sha256").update(JSON.stringify([tenantId,service.id,scope.providerId,observation.eventRef])).digest("hex");
  return {schemaVersion:1 as const,tenantId,serviceId:service.id,eventType:service.canonicalEvent,
    canonicalRef:observation.canonicalRef,entityIdentity,eventIdentity,occurredAt:observation.occurredAt,
    data:observation.data,provenance:{providerId:scope.providerId,sourceProofHash:scope.sourceProofHash}};
}
