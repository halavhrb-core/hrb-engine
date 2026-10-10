import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { requireDb } from "./_helpers";
import { AUTOMATION_EVENTS } from "../capabilities/dynamicCapabilityKernel";
import { ingestSensorObservation, enqueueProvenTask } from "../evidence/service";
import { freshness } from "../evidence/policy";

const metrics = z.enum(['temp_c','rh_pct','co2_ppm','weight_kg']);
function admin(user: { role: string }) {
  if (user.role !== 'admin') throw new TRPCError({code:'FORBIDDEN',message:'BUSINESS_ADMIN_REQUIRED'});
}
const monitoring = admittedEnterpriseProcedure('monitoring','monitoring');
export const evidenceOperationsRouter = router({
  configureSensor: monitoring.input(z.object({
    deviceId:z.string().uuid(), assetRef:z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/), metric:metrics,
    liveSeconds:z.number().int().min(1).max(86400), unknownSeconds:z.number().int().min(1).max(604800),
    maxGapSeconds:z.number().int().min(1), breachSeconds:z.number().int().min(1).max(86400),
    upperLimit:z.number().finite().nullable(), lowerLimit:z.number().finite().nullable(),
  }).strict().refine(p=>p.liveSeconds<=p.unknownSeconds && p.maxGapSeconds<=p.liveSeconds &&
    (p.upperLimit===null || p.lowerLimit===null || p.lowerLimit<p.upperLimit),'INVALID_SENSOR_POLICY'))
    .mutation(async({ctx,input:p})=>{
      admin(ctx.user); const db=await requireDb();
      const r=await db.execute(sql`INSERT INTO hrb_sensor_policies
        (tenant_id,device_id,asset_ref,metric,live_seconds,unknown_seconds,max_gap_seconds,breach_seconds,upper_limit,lower_limit,created_by)
        SELECT ${ctx.tenantId},d.id,${p.assetRef},${p.metric},${p.liveSeconds},${p.unknownSeconds},${p.maxGapSeconds},
          ${p.breachSeconds},${p.upperLimit},${p.lowerLimit},${ctx.user.id}
        FROM tenant_devices d JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
        WHERE d.tenant_id=${ctx.tenantId} AND d.id=${p.deviceId}::uuid AND d.device_type IN ('SENSOR','IOT')
          AND d.archived_at IS NULL AND b.is_active=true
        ON CONFLICT(tenant_id,device_id,metric) DO NOTHING RETURNING device_id`);
      if(!r.rows[0]) throw new TRPCError({code:'CONFLICT',message:'SENSOR_NOT_AVAILABLE_OR_POLICY_EXISTS'});
      return {configured:true,liveVerified:false};
    }),
  recordObservation: monitoring.input(z.object({deviceId:z.string().uuid(),metric:metrics,
    externalEventId:z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),observedAt:z.string().datetime(),
    value:z.number().finite(),batteryPct:z.number().min(0).max(100).optional()}).strict())
    .mutation(async({ctx,input})=>{admin(ctx.user);return ingestSensorObservation(ctx.tenantId,ctx.user.id,input);}),
  liveSensors: monitoring.input(z.object({limit:z.number().int().min(1).max(200).default(100)}).default({limit:100}))
    .query(async({ctx,input})=>{
      const db=await requireDb();
      const r=await db.execute(sql`SELECT p.device_id,p.asset_ref,p.metric,p.live_seconds,p.unknown_seconds,
        p.max_gap_seconds,p.breach_seconds,p.upper_limit,p.lower_limit,r.value,r.observed_at,r.proof_entry_id
        FROM hrb_sensor_policies p JOIN tenant_devices d ON d.tenant_id=p.tenant_id AND d.id=p.device_id
        JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
        LEFT JOIN LATERAL(SELECT value,observed_at,proof_entry_id FROM hrb_sensor_readings
          WHERE tenant_id=p.tenant_id AND device_id=p.device_id AND metric=p.metric
          ORDER BY observed_at DESC,received_at DESC LIMIT 1)r ON true
        WHERE p.tenant_id=${ctx.tenantId} AND p.enabled=true AND d.archived_at IS NULL AND b.is_active=true
        ORDER BY p.asset_ref,p.device_id,p.metric LIMIT ${input.limit}`);
      const now=new Date();
      return r.rows.map(p=>{
        const observedAt=p.observed_at ? new Date(p.observed_at as string).toISOString():null;
        const state=freshness(observedAt,{liveSeconds:Number(p.live_seconds),unknownSeconds:Number(p.unknown_seconds),
          maxGapSeconds:Number(p.max_gap_seconds),breachSeconds:Number(p.breach_seconds),
          upperLimit:p.upper_limit as number|null,lowerLimit:p.lower_limit as number|null},now);
        return {deviceId:String(p.device_id),assetRef:String(p.asset_ref),metric:String(p.metric),freshness:state,
          value:state==='LIVE'?Number(p.value):null,lastObservedValue:p.value===null?null:Number(p.value),
          observedAt,evidenceIds:p.proof_entry_id?[String(p.proof_entry_id)]:[],source:'AUTHENTICATED_USER_OBSERVATION'};
      });
    }),
  queueTask: admittedEnterpriseProcedure('integrations','integrations').input(z.object({
    proofEntryId:z.string().uuid(),event:z.enum(AUTOMATION_EVENTS),entityRef:z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),
  }).strict()).mutation(async({ctx,input})=>{admin(ctx.user);return enqueueProvenTask(ctx.tenantId,ctx.user.id,input);}),
  jobs: admittedEnterpriseProcedure('integrations','integrations').query(async({ctx})=>{
    admin(ctx.user);const db=await requireDb();
    return (await db.execute(sql`SELECT job_id,event,entity_ref,state,proof_entry_id,task_id,created_at,completed_at,
      attempt_count,next_attempt_at,last_failure_code
      FROM hrb_evidence_jobs WHERE tenant_id=${ctx.tenantId} ORDER BY created_at DESC LIMIT 100`)).rows;
  }),
});
