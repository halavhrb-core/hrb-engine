import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import { FABRIC_SERVICES, getFabricService, pathReceiptSchema, deriveFabricState, type PathSelectionInput, type PathReceipt } from "../../shared/integration-fabric";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";

type Settings = Record<string, unknown>;
function object(value:unknown):Settings { return value && typeof value === "object" && !Array.isArray(value) ? value as Settings : {}; }
function receipt(value:unknown):PathReceipt|null { const p=pathReceiptSchema.safeParse(value); return p.success?p.data:null; }

export async function getFabricServices(user:User) {
  const db=await getDb(); if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
  const tenantId=resolveTenantId(user);
  const tenants=await db.execute(sql`SELECT settings FROM tenants WHERE id=${tenantId} AND is_active=true`);
  if(!tenants.rows[0]) throw new TRPCError({code:"FORBIDDEN"});
  const choices=object(object((tenants.rows[0] as {settings:unknown}).settings).integrationFabric);
  const rows=await db.execute(sql`SELECT integration_type,status,last_checked_at,last_check_result
    FROM integration_registry WHERE tenant_id=${tenantId} ORDER BY updated_at ASC,id ASC`);
  const connections=new Map(rows.rows.map(row=>[(row as {integration_type:string}).integration_type,row as {
    status:string;last_checked_at:string|null;last_check_result:string|null}]));
  return Promise.all(FABRIC_SERVICES.map(async service=>{
    let nativeAllowed=true;
    try { await assertEnterpriseAccess(user,service.module,service.permission); }
    catch(error) { if(error instanceof TRPCError && error.code==="FORBIDDEN") nativeAllowed=false; else throw error; }
    const detectedProviderIntegrationId=service.providerIds.find(id=>{
      const entry=connections.get(id);
      return entry && !["DISABLED","REVOKED","SUSPENDED"].includes(entry.status);
    })??null;
    const saved=receipt(choices[service.id]);
    const row=saved?.providerIntegrationId?connections.get(saved.providerIntegrationId):undefined;
    return {...service,receipt:saved,nativeAllowed,detectedProviderIntegrationId,state:deriveFabricState(saved,row?{
      status:row.status,checkedAt:row.last_checked_at,checkResult:row.last_check_result}:undefined),
      operationalAcceptance:"UNVERIFIED" as const};
  }));
}

/** Metadata only: no provider calls, secret writes, module grants or business-data import. */
export async function selectFabricPath(user:User,input:PathSelectionInput) {
  const db=await getDb(); if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE"});
  const tenantId=resolveTenantId(user);
  const service=getFabricService(input.serviceId)!;
  if(input.path==="HRB_NATIVE" || input.completeWithHrb)
    await assertEnterpriseAccess(user,service.module,service.permission);
  const requestHash=createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const auditId="fabric:"+createHash("sha256").update(input.idempotencyKey).digest("hex");
  return db.transaction(async tx=>{
    const found=await tx.execute(sql`SELECT settings FROM tenants WHERE id=${tenantId} AND is_active=true FOR UPDATE`);
    if(!found.rows[0]) throw new TRPCError({code:"FORBIDDEN"});
    const replay=await tx.execute(sql`SELECT new_value FROM audit_trail WHERE tenant_id=${tenantId}
      AND action='SERVICE_EXECUTION_PATH_SELECTED' AND entity_type='integration_fabric' AND entity_id=${auditId} LIMIT 1`);
    if(replay.rows[0]) {
      const value=(replay.rows[0] as {new_value:{requestHash:string;receipt:unknown}}).new_value;
      if(value.requestHash!==requestHash) throw new TRPCError({code:"CONFLICT",message:"مفتاح المحاولة مستخدم لاختيار مختلف"});
      return pathReceiptSchema.parse(value.receipt);
    }
    const settings=object((found.rows[0] as {settings:unknown}).settings);
    const choices=object(settings.integrationFabric);
    const previous=receipt(choices[service.id]);
    if((previous?.revision??0)!==input.expectedRevision)
      throw new TRPCError({code:"CONFLICT",message:"تغيرت طريقة التشغيل؛ أعد تحميل الحالة قبل الحفظ"});
    const next:PathReceipt={serviceId:input.serviceId,
      executionPath:input.path==="HRB_NATIVE"?"HRB_NATIVE":input.completeWithHrb?"HYBRID":"LINK_EXISTING",
      providerIntegrationId:input.providerIntegrationId,revision:(previous?.revision??0)+1,selectedAt:new Date().toISOString()};
    await tx.execute(sql`UPDATE tenants SET settings=jsonb_set(COALESCE(settings,'{}'::jsonb),
      '{integrationFabric}',${JSON.stringify({...choices,[service.id]:next})}::jsonb,true) WHERE id=${tenantId}`);
    await tx.execute(sql`INSERT INTO audit_trail(tenant_id,actor_id,action,entity_type,entity_id,new_value)
      VALUES(${tenantId},${user.openId},'SERVICE_EXECUTION_PATH_SELECTED','integration_fabric',${auditId},
      ${JSON.stringify({requestHash,receipt:next})}::jsonb)`);
    return next;
  });
}
