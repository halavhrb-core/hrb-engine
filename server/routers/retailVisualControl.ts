import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";

const hash64 = z.string().regex(/^[a-f0-9]{64}$/i);
const eventTypes = ["ITEM_EXIT","SHELF_SNAPSHOT","RECEIVING_MOVEMENT","ZONE_PRESENCE","ACCESS_EVENT","POS_SALE","INVENTORY_MOVEMENT"] as const;
const correlationStates = ["MATCHED","UNMATCHED_POS","UNMATCHED_INVENTORY","OBSCURED","PENDING_QUORUM","REVIEW_REQUIRED"] as const;
const forbiddenPayload = /(https?:\/\/|rtsp:\/\/|data:|base64|password|secret|token|face|facial|biometric|plate|audio)/i;

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
function requireOwner(ctx: { user: { role?: string; tenantRole?: string | null } | null | undefined }) {
  const role = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner","business_owner"].includes(role || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_VISUAL_CONTROL_REQUIRED" });
  }
}
function angleFor(state: typeof correlationStates[number], eventType: typeof eventTypes[number]) {
  if (state === "OBSCURED") return { angle: "TOP", seconds: 20, purpose: "OBSCURED_STOCK", text: "صوّر المنطقة المحددة من الأعلى لمدة 20 ثانية مع إظهار كامل الرف دون تصوير أشخاص." };
  if (eventType === "ITEM_EXIT") return { angle: "FRONT", seconds: 5, purpose: "UNMATCHED_ITEM_EXIT", text: "صوّر نقطة خروج القطعة من الأمام لمدة 5 ثوانٍ مع إظهار السلعة فقط." };
  return { angle: "WIDE", seconds: 20, purpose: "SHELF_COUNT", text: "صوّر الرف كاملًا بزاوية واسعة لمدة 20 ثانية دون تصوير أشخاص." };
}

export const retailVisualControlRouter = router({
  ingestSignal: admittedTenantProcedure.input(z.object({
    closureId: z.string().uuid(), siteId: z.string().uuid(), zoneId: z.string().uuid().optional(),
    eventType: z.enum(eventTypes), skuRef: z.string().trim().min(1).max(160).optional(),
    quantity: z.number().finite().nonnegative().optional(), confidence: z.number().min(0).max(1),
    occurredAt: z.string().datetime(), sourceEvidenceHash: hash64,
    posEvidenceHash: hash64.optional(), inventoryEvidenceHash: hash64.optional(),
    subjectRefHash: hash64.optional(), sourceEventRef: z.string().trim().min(1).max(256),
    obscured: z.boolean().default(false), initialInventoryMode: z.boolean().default(false),
  })).mutation(async ({ctx,input}) => {
    if (forbiddenPayload.test(input.sourceEventRef) || forbiddenPayload.test(input.skuRef || "")) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "VISUAL_METADATA_ONLY_BOUNDARY" });
    }
    if (input.eventType === "ITEM_EXIT" && !input.skuRef) throw new TRPCError({ code: "BAD_REQUEST", message: "ITEM_EXIT_SKU_REQUIRED" });
    const occurredAt = new Date(input.occurredAt);
    if (occurredAt.getTime() > Date.now() + 300000) throw new TRPCError({ code: "BAD_REQUEST", message: "VISUAL_EVENT_IN_FUTURE" });
    const db = await dbOrThrow();
    const eventId = randomUUID();
    const eventKey = digest([ctx.tenantId,input.closureId,input.siteId,input.zoneId||"SITE",input.eventType,input.sourceEventRef,input.sourceEvidenceHash].join("|"));
    let state: typeof correlationStates[number] = "REVIEW_REQUIRED";
    if (input.obscured) state = "OBSCURED";
    else if (input.eventType === "ITEM_EXIT") state = input.posEvidenceHash && input.inventoryEvidenceHash ? "MATCHED" : input.posEvidenceHash ? "UNMATCHED_INVENTORY" : "UNMATCHED_POS";
    else if (input.eventType === "ZONE_PRESENCE" || input.eventType === "ACCESS_EVENT") state = "PENDING_QUORUM";
    const inserted = await db.execute(sql`
      INSERT INTO retail_visual_events
        (event_id,tenant_id,closure_id,site_id,zone_id,event_key,event_type,sku_ref,quantity,confidence,occurred_at,
         source_evidence_hash,pos_evidence_hash,inventory_evidence_hash,subject_ref_hash,correlation_status)
      VALUES
        (${eventId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,
         ${eventKey},${input.eventType},${input.skuRef ?? null},${input.quantity ?? null},${input.confidence},${input.occurredAt}::timestamptz,
         ${input.sourceEvidenceHash.toLowerCase()},${input.posEvidenceHash?.toLowerCase() ?? null},
         ${input.inventoryEvidenceHash?.toLowerCase() ?? null},${input.subjectRefHash?.toLowerCase() ?? null},${state})
      ON CONFLICT (tenant_id,event_key) DO NOTHING RETURNING event_id
    `);
    const storedId = String((inserted.rows[0] as {event_id?: string}|undefined)?.event_id || eventId);
    let captureRequestId: string | null = null;
    let ownerAlertId: string | null = null;
    if (state === "OBSCURED" && input.initialInventoryMode) {
      const plan = angleFor(state,input.eventType);
      captureRequestId = randomUUID();
      const requestKey = digest([eventKey,plan.purpose,plan.angle,String(plan.seconds)].join("|"));
      await db.execute(sql`
        INSERT INTO retail_visual_capture_requests
          (request_id,tenant_id,closure_id,site_id,zone_id,trigger_event_id,request_key,purpose,angle,duration_seconds,instruction_ar,expires_at)
        VALUES (${captureRequestId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,
          ${storedId}::uuid,${requestKey},${plan.purpose},${plan.angle},${plan.seconds},${plan.text},now()+interval '30 minutes')
        ON CONFLICT (tenant_id,request_key) DO NOTHING
      `);
      ownerAlertId = randomUUID();
      const code = "CAMERA_ZONE_OBSCURED";
      const alertKey = digest([eventKey,code].join("|"));
      await db.execute(sql`
        INSERT INTO retail_owner_visual_alerts
          (alert_id,tenant_id,closure_id,site_id,event_id,alert_key,code,severity,detail)
        VALUES (${ownerAlertId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${storedId}::uuid,
          ${alertKey},${code},${state === "UNMATCHED_POS" ? "CRITICAL" : "HIGH"},
          jsonb_build_object('skuRef',${input.skuRef ?? null},'quantity',${input.quantity ?? null},'occurredAt',${input.occurredAt},'captureRequestId',${captureRequestId}))
        ON CONFLICT (tenant_id,alert_key) DO NOTHING
      `);
    }
    if (["UNMATCHED_POS","UNMATCHED_INVENTORY"].includes(state)) {
      ownerAlertId = randomUUID();
      const code = state === "UNMATCHED_POS" ? "ITEM_EXIT_WITHOUT_POS" : "STOCK_MOVEMENT_UNMATCHED";
      const alertKey = digest([eventKey,code].join("|"));
      const visibleAfter = state === "UNMATCHED_POS" ? "15 minutes" : "24 hours";
      await db.execute(sql`
        INSERT INTO retail_owner_visual_alerts
          (alert_id,tenant_id,closure_id,site_id,event_id,alert_key,code,severity,detail,visible_after)
        VALUES (${ownerAlertId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${storedId}::uuid,
          ${alertKey},${code},${state === "UNMATCHED_POS" ? "CRITICAL" : "HIGH"},
          jsonb_build_object('skuRef',${input.skuRef ?? null},'quantity',${input.quantity ?? null},'occurredAt',${input.occurredAt},'automaticRetry',true),
          now()+${visibleAfter}::interval)
        ON CONFLICT (tenant_id,alert_key) DO NOTHING
      `);
    }
    await recordAuditEvent({userId:ctx.user.id,tenantId:ctx.tenantId,action:"retail_visual_signal_ingested",entityType:"retail_visual_event",entityId:storedId,metadata:{eventType:input.eventType,correlationStatus:state,captureAutoIssued:Boolean(captureRequestId),ownerAlertCreated:Boolean(ownerAlertId),mediaStored:false},auditStatus:"success"});
    return {eventId:storedId,correlationStatus:state,captureAutoIssued:Boolean(captureRequestId),ownerAlertCreated:Boolean(ownerAlertId),humanConfirmationRequired:false,mediaStored:false};
  }),

  scheduleInitialInventoryCapture: admittedTenantProcedure.input(z.object({
    closureId:z.string().uuid(), inventoryPass:z.union([z.literal(1),z.literal(2)])
  })).mutation(async ({ctx,input}) => {
    requireOwner(ctx); const db=await dbOrThrow();
    const prior=await db.execute(sql`
      SELECT count(DISTINCT inventory_pass)::int AS passes
      FROM retail_visual_capture_requests
      WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid
        AND capture_phase='INITIAL_INVENTORY'
    `);
    if (Number((prior.rows[0] as {passes?:number}|undefined)?.passes || 0) >= 2) {
      throw new TRPCError({code:"PRECONDITION_FAILED",message:"INITIAL_INVENTORY_CAPTURE_ALREADY_COMPLETE"});
    }
    const zones=await db.execute(sql`
      SELECT site_id,zone_id,zone_ref FROM retail_closure_zones
      WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid
        AND zone_type IN ('AISLE','BAY','SHELF','WAREHOUSE_BIN','BACKROOM')
    `);
    let issued=0;
    for (const row of zones.rows as Array<{site_id:string;zone_id:string;zone_ref:string}>) {
      const key=digest([ctx.tenantId,input.closureId,row.zone_id,"INITIAL_INVENTORY",String(input.inventoryPass)].join("|"));
      const id=randomUUID();
      const result=await db.execute(sql`
        INSERT INTO retail_visual_capture_requests
          (request_id,tenant_id,closure_id,site_id,zone_id,request_key,purpose,angle,duration_seconds,instruction_ar,capture_phase,inventory_pass,expires_at)
        VALUES (${id},${ctx.tenantId},${input.closureId}::uuid,${row.site_id}::uuid,${row.zone_id}::uuid,${key},
          'SHELF_COUNT','WIDE',20,${"جرد تأسيسي فقط: صوّر "+row.zone_ref+" بزاوية 360°، ثم وجّه الكاميرا تلقائيًا للموضع المحجوب."},
          'INITIAL_INVENTORY',${input.inventoryPass},now()+interval '2 hours')
        ON CONFLICT (tenant_id,request_key) DO NOTHING RETURNING request_id
      `);
      if (result.rows[0]) issued++;
    }
    return {mode:"INITIAL_INVENTORY_ONLY" as const,maximumPasses:2,inventoryPass:input.inventoryPass,requestsIssued:issued,recurringCapture:false,humanDataEntryRequired:false};
  }),

  recordGateResult: admittedTenantProcedure.input(z.object({
    closureId:z.string().uuid(),eventId:z.string().uuid(),gateNo:z.number().int().min(1).max(7),
    gateKey:z.enum(["ACQUISITION","IDENTITY_LOCATION","POS_INVOICE","INVENTORY_MOVEMENT","ACCOUNTING_SETTLEMENT","BLIND_DUAL_REVIEW","FINAL_CONTROL"]),
    lane:z.enum(["SOURCE","RIGHT_BLIND","LEFT_BLIND","CONTROL"]),attempt:z.number().int().min(1).max(7),
    result:z.enum(["GREEN_VERIFIED","RETRY_REQUIRED","INSUFFICIENT_EVIDENCE","RED_ANOMALY"]),
    inputDigest:hash64,outputDigest:hash64,report:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),z.null()])),
  })).mutation(async ({ctx,input}) => {
    const db=await dbOrThrow();
    if (input.gateNo===6 && !["RIGHT_BLIND","LEFT_BLIND"].includes(input.lane)) throw new TRPCError({code:"BAD_REQUEST",message:"BLIND_GATE_REQUIRES_ISOLATED_LANE"});
    if (input.gateNo<6 && input.lane!=="SOURCE") throw new TRPCError({code:"BAD_REQUEST",message:"SOURCE_GATE_LANE_REQUIRED"});
    if (input.gateNo===7 && input.lane!=="CONTROL") throw new TRPCError({code:"BAD_REQUEST",message:"FINAL_GATE_CONTROL_LANE_REQUIRED"});
    await db.execute(sql`
      INSERT INTO retail_visual_gate_runs
        (gate_run_id,tenant_id,closure_id,event_id,gate_no,gate_key,lane,attempt,result,input_digest,output_digest,report)
      VALUES (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${input.eventId}::uuid,${input.gateNo},${input.gateKey},
        ${input.lane},${input.attempt},${input.result},${input.inputDigest.toLowerCase()},${input.outputDigest.toLowerCase()},${JSON.stringify(input.report)}::jsonb)
      ON CONFLICT (tenant_id,event_id,gate_no,lane,attempt) DO NOTHING
    `);
    return {accepted:true,otherLaneReportExposed:false,ownerAlertCreated:false};
  }),

  finalizeSevenGates: admittedTenantProcedure.input(z.object({
    closureId:z.string().uuid(),eventId:z.string().uuid(),attempt:z.number().int().min(1).max(7)
  })).mutation(async ({ctx,input}) => {
    const db=await dbOrThrow();
    const rows=await db.execute(sql`
      SELECT gate_no,lane,result,output_digest FROM retail_visual_gate_runs
      WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND event_id=${input.eventId}::uuid AND attempt=${input.attempt}
    `);
    const runs=rows.rows as Array<{gate_no:number;lane:string;result:string;output_digest:string}>;
    const sourceGates=[1,2,3,4,5].every(no=>runs.some(r=>Number(r.gate_no)===no&&r.lane==="SOURCE"&&r.result==="GREEN_VERIFIED"));
    const right=runs.find(r=>Number(r.gate_no)===6&&r.lane==="RIGHT_BLIND");
    const left=runs.find(r=>Number(r.gate_no)===6&&r.lane==="LEFT_BLIND");
    const blindMatch=Boolean(right&&left&&right.result==="GREEN_VERIFIED"&&left.result==="GREEN_VERIFIED"&&right.output_digest===left.output_digest);
    let decision:"GREEN_VERIFIED"|"RETRY_REQUIRED"|"RED_ANOMALY" = sourceGates&&blindMatch ? "GREEN_VERIFIED" : input.attempt<7 ? "RETRY_REQUIRED" : "RED_ANOMALY";
    const controlDigest=digest([input.eventId,String(input.attempt),String(sourceGates),right?.output_digest||"",left?.output_digest||"",decision].join("|"));
    await db.execute(sql`
      INSERT INTO retail_visual_final_decisions
        (decision_id,tenant_id,closure_id,event_id,right_report_digest,left_report_digest,control_digest,decision,retry_count,owner_visible,visible_after)
      VALUES (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${input.eventId}::uuid,
        ${right?.output_digest || digest("MISSING_RIGHT")},${left?.output_digest || digest("MISSING_LEFT")},${controlDigest},${decision},
        ${input.attempt-1},${decision==="RED_ANOMALY"},${decision==="RED_ANOMALY" ? new Date(Date.now()+15*60*1000).toISOString() : null}::timestamptz)
      ON CONFLICT (tenant_id,event_id) DO UPDATE SET control_digest=EXCLUDED.control_digest,decision=EXCLUDED.decision,
        retry_count=EXCLUDED.retry_count,owner_visible=EXCLUDED.owner_visible,visible_after=EXCLUDED.visible_after,decided_at=now()
    `);
    return {decision,automaticRetry:decision==="RETRY_REQUIRED",nextAttempt:decision==="RETRY_REQUIRED"?input.attempt+1:null,ownerVisible:decision==="RED_ANOMALY",greenVerified:decision==="GREEN_VERIFIED"};
  }),

  ownerAlerts: admittedTenantProcedure.input(z.object({closureId:z.string().uuid(),status:z.enum(["OPEN","CORRELATED","RESOLVED","DISMISSED_WITH_EVIDENCE"]).default("OPEN")})).query(async ({ctx,input}) => {
    requireOwner(ctx); const db=await dbOrThrow();
    return (await db.execute(sql`
      SELECT alert_id,site_id,code,severity,detail,status,created_at,resolved_at
      FROM retail_owner_visual_alerts WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status=${input.status} AND visible_after <= now() AND (snoozed_until IS NULL OR snoozed_until <= now())
      ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,created_at DESC LIMIT 1000
    `)).rows;
  }),

  captureQueue: admittedTenantProcedure.input(z.object({closureId:z.string().uuid()})).query(async ({ctx,input}) => {
    requireOwner(ctx); const db=await dbOrThrow();
    return (await db.execute(sql`
      SELECT request_id,site_id,zone_id,purpose,angle,duration_seconds,instruction_ar,status,expires_at,created_at
      FROM retail_visual_capture_requests WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid
        AND status IN ('AUTO_ISSUED','DELIVERED','EVIDENCE_RECEIVED') ORDER BY created_at DESC LIMIT 1000
    `)).rows;
  }),
});
