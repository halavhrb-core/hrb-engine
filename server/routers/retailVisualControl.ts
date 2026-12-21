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
const saleSectors = ["inventory", "grocery", "spare_parts"] as const;
const cameraRoles = ["FRONT", "BAGGING", "EXIT", "CASH_DRAWER"] as const;
const observationTypes = ["ITEM_SEEN", "ITEM_BAGGED", "ITEM_EXIT", "CASH_COUNT", "CARD_TOTAL"] as const;

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
function money(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function inclusiveVat(total: number, rate: number) { return rate <= 0 ? 0 : money(total - total / (1 + rate / 100)); }
function isOwner(ctx: { user: { role?: string; tenantRole?: string | null } | null | undefined }) {
  const role = ctx.user?.tenantRole?.trim().toLowerCase();
  return Boolean(ctx.user && ctx.user.role === "admin" && ["owner", "business_owner"].includes(role || ""));
}
function requireOwner(ctx: { user: { role?: string; tenantRole?: string | null } | null | undefined }) {
  if (!isOwner(ctx)) throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_VISUAL_CONTROL_REQUIRED" });
}
async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>) {
  await recordAuditEvent({ userId: ctx.user.id, tenantId: ctx.tenantId, action, entityType, entityId, metadata, auditStatus: "success" });
}
async function requireSaleActor(ctx: { tenantId: string; user: { openId: string; role?: string; tenantRole?: string | null } }, branchId: number, cashDrawerRef: string) {
  if (isOwner(ctx)) return;
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT scope_id FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId}
      AND role_key='CASHIER_BUYER' AND status='ACTIVE'
      AND branch_id=${branchId} AND cash_drawer_ref=${cashDrawerRef}
      AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
    LIMIT 1
  `);
  if (!result.rows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "EMERGENCY_POS_SCOPE_FORBIDDEN" });
}
function angleFor(state: typeof correlationStates[number], eventType: typeof eventTypes[number]) {
  if (state === "OBSCURED") return { angle: "TOP", seconds: 20, purpose: "OBSCURED_STOCK", text: "صوّر المنطقة المحددة من الأعلى لمدة 20 ثانية مع إظهار كامل الرف دون تصوير أشخاص." };
  if (eventType === "ITEM_EXIT") return { angle: "FRONT", seconds: 5, purpose: "UNMATCHED_ITEM_EXIT", text: "صوّر نقطة خروج القطعة من الأمام لمدة 5 ثوانٍ مع إظهار السلعة فقط." };
  return { angle: "WIDE", seconds: 20, purpose: "SHELF_COUNT", text: "صوّر الرف كاملًا بزاوية واسعة لمدة 20 ثانية دون تصوير أشخاص." };
}

type SaleSector = typeof saleSectors[number];
type StockRow = {
  id: number; sku_ref: string; barcode: string | null; name: string; quantity: string;
  sell_price: string; vat_rate: string; branch_id?: number | null; warehouse_id?: number | null;
};
async function lockStock(tx: any, tenantId: string, sector: SaleSector, itemId: number): Promise<StockRow | null> {
  const result = sector === "inventory"
    ? await tx.execute(sql`SELECT id,sku AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text,branch_id,warehouse_id FROM inventory_items WHERE tenant_id=${tenantId} AND id=${itemId} AND is_active=true FOR UPDATE`)
    : sector === "grocery"
      ? await tx.execute(sql`SELECT id,barcode AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text,NULL::int AS branch_id,NULL::int AS warehouse_id FROM grocery_items WHERE tenant_id=${tenantId} AND id=${itemId} AND is_active=true FOR UPDATE`)
      : await tx.execute(sql`SELECT id,sku AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text,NULL::int AS branch_id,NULL::int AS warehouse_id FROM spare_parts WHERE tenant_id=${tenantId} AND id=${itemId} AND is_active=true FOR UPDATE`);
  return (result.rows[0] as StockRow | undefined) ?? null;
}
async function findStockByCode(db: any, tenantId: string, code: string, branchId: number) {
  const result = await db.execute(sql`
    SELECT * FROM (
      SELECT 'inventory'::text AS sector,id,sku AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text
      FROM inventory_items WHERE tenant_id=${tenantId} AND is_active=true AND (barcode=${code} OR sku=${code}) AND (branch_id IS NULL OR branch_id=${branchId})
      UNION ALL
      SELECT 'grocery'::text AS sector,id,barcode AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text
      FROM grocery_items WHERE tenant_id=${tenantId} AND is_active=true AND (barcode=${code} OR COALESCE(plu,'')=${code})
      UNION ALL
      SELECT 'spare_parts'::text AS sector,id,sku AS sku_ref,barcode,name,quantity::text,sell_price::text,vat_rate::text
      FROM spare_parts WHERE tenant_id=${tenantId} AND is_active=true AND (barcode=${code} OR sku=${code})
    ) matches ORDER BY sector,id LIMIT 10
  `);
  return result.rows;
}
async function resolveRecoverySku(db: any, tenantId: string, skuRef: string) {
  const result = await db.execute(sql`
    SELECT * FROM (
      SELECT 'inventory'::text AS sector,id,sku AS sku_ref,name,sell_price::text,vat_rate::text FROM inventory_items WHERE tenant_id=${tenantId} AND is_active=true AND (sku=${skuRef} OR barcode=${skuRef})
      UNION ALL
      SELECT 'grocery'::text AS sector,id,barcode AS sku_ref,name,sell_price::text,vat_rate::text FROM grocery_items WHERE tenant_id=${tenantId} AND is_active=true AND (barcode=${skuRef} OR COALESCE(plu,'')=${skuRef})
      UNION ALL
      SELECT 'spare_parts'::text AS sector,id,sku AS sku_ref,name,sell_price::text,vat_rate::text FROM spare_parts WHERE tenant_id=${tenantId} AND is_active=true AND (sku=${skuRef} OR barcode=${skuRef})
    ) x LIMIT 3
  `);
  return result.rows as Array<{ sector: SaleSector; id: number; sku_ref: string; name: string; sell_price: string; vat_rate: string }>;
}

const cameraObservationPayload = z.object({
  recoveryId: z.string().uuid(), closureId: z.string().uuid(), siteId: z.string().uuid(),
  cameraRole: z.enum(cameraRoles), observationType: z.enum(observationTypes),
  skuRef: z.string().trim().min(1).max(160).optional(), quantity: z.number().nonnegative().optional(), amount: z.number().nonnegative().optional(),
  confidence: z.number().min(0).max(1), occurredAt: z.string().datetime(), evidenceHash: hash64, sourceEventRefHash: hash64,
}).superRefine((value, ctx) => {
  const item = ["ITEM_SEEN","ITEM_BAGGED","ITEM_EXIT"].includes(value.observationType);
  if (item && (!value.skuRef || value.quantity === undefined)) ctx.addIssue({ code: "custom", message: "ITEM_OBSERVATION_REQUIRES_SKU_AND_QUANTITY" });
  if (!item && value.amount === undefined) ctx.addIssue({ code: "custom", message: "MONEY_OBSERVATION_REQUIRES_AMOUNT" });
});

export const retailVisualControlRouter = router({
  lookupEmergencyBarcode: admittedTenantProcedure.input(z.object({
    code: z.string().trim().min(1).max(160), branchId: z.number().int().positive(), cashDrawerRef: z.string().trim().min(2).max(96),
  })).query(async ({ ctx, input }) => {
    await requireSaleActor(ctx, input.branchId, input.cashDrawerRef);
    const db = await dbOrThrow();
    const matches = await findStockByCode(db, ctx.tenantId, input.code, input.branchId);
    return { state: matches.length === 1 ? "RESOLVED" as const : matches.length === 0 ? "NOT_FOUND" as const : "AMBIGUOUS" as const, matches };
  }),

  postEmergencySale: admittedTenantProcedure.input(z.object({
    saleRef: z.string().trim().min(8).max(128), branchId: z.number().int().positive(), warehouseId: z.number().int().positive().optional(),
    cashDrawerRef: z.string().trim().min(2).max(96), sourceKind: z.enum(["MOBILE_CAMERA","KEYBOARD_WEDGE_SCANNER","MANUAL"]),
    paymentMethod: z.enum(["CASH","MADA","CARD","OTHER"]), occurredAt: z.string().datetime().optional(), evidenceHash: hash64.optional(),
    lines: z.array(z.object({ sector: z.enum(saleSectors), itemId: z.number().int().positive(), quantity: z.number().positive().max(10000) })).min(1).max(200),
  })).mutation(async ({ ctx, input }) => {
    await requireSaleActor(ctx, input.branchId, input.cashDrawerRef);
    const db = await dbOrThrow();
    const merged = new Map<string,{sector:SaleSector;itemId:number;quantity:number}>();
    for (const line of input.lines) {
      const key = `${line.sector}:${line.itemId}`; const prior = merged.get(key);
      merged.set(key, { sector: line.sector, itemId: line.itemId, quantity: money((prior?.quantity ?? 0) + line.quantity) });
    }
    const result = await db.transaction(async (tx: any) => {
      // Serialize identical sale references before checking stock. A concurrent
      // retry must still find the first receipt after the last unit was sold.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${ctx.tenantId}), hashtext(${input.saleRef}))`);
      const replayReceipt = async () => {
        const { rows: [sale] } = await tx.execute(sql`
          SELECT sale_id,receipt_number,total,subtotal,vat_total,status,branch_id,warehouse_id,
                 cash_drawer_ref,cashier_user_id,source_kind,payment_method,evidence_hash
          FROM retail_emergency_sales
          WHERE tenant_id=${ctx.tenantId} AND sale_ref=${input.saleRef} LIMIT 1
        `);
        if (!sale) return null;
        const conflict = () => new TRPCError({ code: "CONFLICT", message: "SALE_REFERENCE_CONFLICT" });
        // Queued retries may add a client timestamp after losing a response.
        // Preserve the original sale time and compare the business fields.
        if (sale.status !== "POSTED" || sale.branch_id !== input.branchId ||
            sale.warehouse_id !== (input.warehouseId ?? null) || sale.cash_drawer_ref !== input.cashDrawerRef ||
            sale.cashier_user_id !== ctx.user.id || sale.source_kind !== input.sourceKind ||
            sale.payment_method !== input.paymentMethod || sale.evidence_hash !== (input.evidenceHash?.toLowerCase() ?? null)) {
          throw conflict();
        }
        const lines = await tx.execute(sql`
          SELECT source_sector,item_id,quantity FROM retail_emergency_sale_lines
          WHERE tenant_id=${ctx.tenantId} AND sale_id=${sale.sale_id}
        `);
        const expected = new Map(merged);
        for (const line of lines.rows) {
          const key = `${line.source_sector}:${line.item_id}`;
          if (expected.get(key)?.quantity !== Number(line.quantity)) throw conflict();
          expected.delete(key);
        }
        if (expected.size) throw conflict();
        return {
          sale_id: sale.sale_id, receipt_number: sale.receipt_number, status: sale.status,
          total: Number(sale.total), subtotal: Number(sale.subtotal), vat_total: Number(sale.vat_total),
          replayed: true, fiscalState: "OPERATIONAL_RECEIPT_ONLY" as const,
        };
      };
      const replay = await replayReceipt();
      if (replay) return replay;
      const branch = await tx.execute(sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.branchId} AND is_active=true LIMIT 1`);
      if (!branch.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "BRANCH_NOT_FOUND" });
      if (input.warehouseId) {
        const warehouse = await tx.execute(sql`SELECT id FROM warehouses WHERE tenant_id=${ctx.tenantId} AND id=${input.warehouseId} AND is_active=true LIMIT 1`);
        if (!warehouse.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "WAREHOUSE_NOT_FOUND" });
      }
      const resolved: Array<{ sector:SaleSector; item:StockRow; quantity:number; subtotal:number; vat:number; total:number }> = [];
      // Independent carts must lock shared stock rows in the same order.
      for (const line of [...merged.values()].sort((a,b) => a.sector.localeCompare(b.sector) || a.itemId - b.itemId)) {
        const item = await lockStock(tx, ctx.tenantId, line.sector, line.itemId);
        if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "SALE_ITEM_NOT_FOUND" });
        if (line.sector === "inventory" && item.branch_id && item.branch_id !== input.branchId) throw new TRPCError({ code: "FORBIDDEN", message: "SALE_ITEM_OUTSIDE_BRANCH" });
        if (line.sector === "inventory" && input.warehouseId && item.warehouse_id && item.warehouse_id !== input.warehouseId) throw new TRPCError({ code: "FORBIDDEN", message: "SALE_ITEM_OUTSIDE_WAREHOUSE" });
        if (Number(item.quantity) < line.quantity) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `INSUFFICIENT_STOCK:${item.sku_ref}` });
        const total = money(Number(item.sell_price) * line.quantity); const vat = inclusiveVat(total, Number(item.vat_rate));
        resolved.push({ sector: line.sector, item, quantity: line.quantity, subtotal: money(total - vat), vat, total });
      }
      const subtotal = money(resolved.reduce((sum,line)=>sum+line.subtotal,0));
      const vatTotal = money(resolved.reduce((sum,line)=>sum+line.vat,0));
      const total = money(resolved.reduce((sum,line)=>sum+line.total,0));
      const saleId = randomUUID(); const now = new Date();
      const receiptNumber = `EPOS-${now.toISOString().slice(0,10).replaceAll("-","")}-${randomUUID().slice(0,8).toUpperCase()}`;
      const inserted = await tx.execute(sql`
        INSERT INTO retail_emergency_sales
          (sale_id,tenant_id,sale_ref,receipt_number,branch_id,warehouse_id,cash_drawer_ref,source_kind,payment_method,subtotal,vat_total,total,cashier_user_id,evidence_hash,occurred_at)
        VALUES (${saleId},${ctx.tenantId},${input.saleRef},${receiptNumber},${input.branchId},${input.warehouseId ?? null},${input.cashDrawerRef},${input.sourceKind},${input.paymentMethod},${subtotal},${vatTotal},${total},${ctx.user.id},${input.evidenceHash?.toLowerCase() ?? null},${input.occurredAt ?? now.toISOString()}::timestamptz)
        ON CONFLICT (tenant_id,sale_ref) DO NOTHING RETURNING sale_id
      `);
      if (!inserted.rows[0]) {
        const existing = await replayReceipt();
        if (!existing) throw new TRPCError({ code: "CONFLICT", message: "SALE_REFERENCE_CONFLICT" });
        return existing;
      }
      for (const line of resolved) {
        const before = Number(line.item.quantity); const after = money(before - line.quantity);
        if (line.sector === "inventory") {
          await tx.execute(sql`UPDATE inventory_items SET quantity=${after},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND id=${line.item.id}`);
          await tx.execute(sql`INSERT INTO inventory_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference,notes,created_by,warehouse_id,source_sector) VALUES (${ctx.tenantId},${line.item.id},'sale',${line.quantity},${before},${after},${line.item.sell_price},${receiptNumber},'HRB emergency mobile POS',${ctx.user.openId},${input.warehouseId ?? line.item.warehouse_id ?? null},'inventory')`);
        } else if (line.sector === "grocery") {
          await tx.execute(sql`UPDATE grocery_items SET quantity=${after},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND id=${line.item.id}`);
          await tx.execute(sql`INSERT INTO grocery_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${line.item.id},'sale',${line.quantity},${before},${after},${line.item.sell_price},${receiptNumber},'HRB emergency mobile POS')`);
        } else {
          await tx.execute(sql`UPDATE spare_parts SET quantity=${after},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND id=${line.item.id}`);
          await tx.execute(sql`INSERT INTO spare_part_movements (tenant_id,part_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${line.item.id},'sale',${line.quantity},${before},${after},${line.item.sell_price},${receiptNumber},'HRB emergency mobile POS')`);
        }
        await tx.execute(sql`INSERT INTO retail_emergency_sale_lines (tenant_id,sale_id,source_sector,item_id,sku_ref,barcode,item_name,quantity,unit_price,vat_rate,line_subtotal,line_vat,line_total) VALUES (${ctx.tenantId},${saleId},${line.sector},${line.item.id},${line.item.sku_ref},${line.item.barcode},${line.item.name},${line.quantity},${line.item.sell_price},${line.item.vat_rate},${line.subtotal},${line.vat},${line.total})`);
      }
      return { sale_id:saleId, receipt_number:receiptNumber, total, subtotal, vat_total:vatTotal, status:"POSTED", replayed:false, fiscalState:"OPERATIONAL_RECEIPT_ONLY" as const };
    });
    await audit(ctx,"retail_emergency_sale_posted","retail_emergency_sale",String((result as any).sale_id),{branchId:input.branchId,cashDrawerRef:input.cashDrawerRef,paymentMethod:input.paymentMethod,replayed:Boolean((result as any).replayed),fiscalState:"OPERATIONAL_RECEIPT_ONLY"});
    return result;
  }),

  recentEmergencySales: admittedTenantProcedure.input(z.object({ branchId:z.number().int().positive(), cashDrawerRef:z.string().trim().min(2).max(96), limit:z.number().int().min(1).max(100).default(30) })).query(async ({ctx,input})=>{
    await requireSaleActor(ctx,input.branchId,input.cashDrawerRef); const db=await dbOrThrow();
    return (await db.execute(sql`SELECT sale_id,sale_ref,receipt_number,payment_method,subtotal,vat_total,total,occurred_at,status FROM retail_emergency_sales WHERE tenant_id=${ctx.tenantId} AND branch_id=${input.branchId} AND cash_drawer_ref=${input.cashDrawerRef} ORDER BY occurred_at DESC LIMIT ${input.limit}`)).rows;
  }),

  createRetroRecovery: admittedTenantProcedure.input(z.object({ closureId:z.string().uuid(),siteId:z.string().uuid(),days:z.number().int().min(1).max(7).default(2),toAt:z.string().datetime().optional() })).mutation(async ({ctx,input})=>{
    requireOwner(ctx); const db=await dbOrThrow(); const toAt=new Date(input.toAt ?? new Date().toISOString());
    if (toAt.getTime()>Date.now()+300000) throw new TRPCError({code:"BAD_REQUEST",message:"RECOVERY_WINDOW_IN_FUTURE"});
    const fromAt=new Date(toAt.getTime()-input.days*86400000); const valid=await db.execute(sql`SELECT site_id FROM retail_closure_sites WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND site_id=${input.siteId}::uuid LIMIT 1`);
    if(!valid.rows[0]) throw new TRPCError({code:"NOT_FOUND",message:"RECOVERY_SITE_NOT_FOUND"});
    const recoveryId=randomUUID(); await db.execute(sql`INSERT INTO retail_retro_recovery_runs (recovery_id,tenant_id,closure_id,site_id,from_at,to_at,requested_days,created_by) VALUES (${recoveryId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${fromAt.toISOString()}::timestamptz,${toAt.toISOString()}::timestamptz,${input.days},${ctx.user.id})`);
    await audit(ctx,"retail_retro_recovery_created","retail_retro_recovery",recoveryId,{siteId:input.siteId,fromAt:fromAt.toISOString(),toAt:toAt.toISOString(),days:input.days});
    return {recoveryId,state:"COLLECTING" as const,fromAt:fromAt.toISOString(),toAt:toAt.toISOString(),maximumDays:7};
  }),

  bindCameraEdge: admittedTenantProcedure.input(z.object({ edgeId:z.string().uuid(),closureId:z.string().uuid(),siteId:z.string().uuid(),cameraRole:z.enum(cameraRoles),channelRefHash:hash64 })).mutation(async ({ctx,input})=>{
    requireOwner(ctx); const db=await dbOrThrow(); const edge=await db.execute(sql`SELECT edge_id,source_kind,connection_state FROM smart_edge_connections WHERE tenant_id=${ctx.tenantId} AND edge_id=${input.edgeId}::uuid LIMIT 1`);
    const row=edge.rows[0] as {source_kind?:string;connection_state?:string}|undefined;
    if(!row || row.connection_state!=="APPROVED" || !["CAMERA_ONVIF","CAMERA_RTSP","NVR_EXPORT"].includes(String(row.source_kind))) throw new TRPCError({code:"PRECONDITION_FAILED",message:"APPROVED_CAMERA_EDGE_REQUIRED"});
    const bindingId=randomUUID(); await db.execute(sql`INSERT INTO retail_camera_edge_bindings (binding_id,tenant_id,edge_id,closure_id,site_id,camera_role,channel_ref_hash,state) VALUES (${bindingId},${ctx.tenantId},${input.edgeId}::uuid,${input.closureId}::uuid,${input.siteId}::uuid,${input.cameraRole},${input.channelRefHash.toLowerCase()},'ACTIVE') ON CONFLICT (tenant_id,edge_id,closure_id,site_id,camera_role,channel_ref_hash) DO UPDATE SET state='ACTIVE',updated_at=now()`);
    await audit(ctx,"retail_camera_edge_bound","retail_camera_edge_binding",bindingId,{edgeId:input.edgeId,siteId:input.siteId,cameraRole:input.cameraRole,rawMediaStored:false});
    return {bindingId,state:"ACTIVE" as const,rawMediaStored:false};
  }),

  collectRetroEdgeEvidence: admittedTenantProcedure.input(z.object({ recoveryId:z.string().uuid() })).mutation(async ({ctx,input})=>{
    requireOwner(ctx); const db=await dbOrThrow(); const run=(await db.execute(sql`SELECT recovery_id,closure_id,site_id,from_at,to_at,state FROM retail_retro_recovery_runs WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid LIMIT 1`)).rows[0] as any;
    if(!run) throw new TRPCError({code:"NOT_FOUND",message:"RECOVERY_RUN_NOT_FOUND"});
    if(run.state==="APPLIED") throw new TRPCError({code:"PRECONDITION_FAILED",message:"RECOVERY_ALREADY_APPLIED"});
    const staged=await db.execute(sql`SELECT raw_payload,provenance FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND entity_type='RETAIL_CAMERA_OBSERVATION' AND raw_payload->>'recoveryId'=${input.recoveryId} LIMIT 10000`);
    let accepted=0,rejected=0;
    for(const row of staged.rows as Array<{raw_payload:unknown;provenance:any}>){
      const parsed=cameraObservationPayload.safeParse(row.raw_payload); if(!parsed.success){rejected++;continue;} const p=parsed.data;
      if(p.closureId!==String(run.closure_id)||p.siteId!==String(run.site_id)){rejected++;continue;}
      const at=new Date(p.occurredAt); if(at<new Date(run.from_at)||at>new Date(run.to_at)){rejected++;continue;}
      const edgeId=String(row.provenance?.edgeId ?? ""); if(!/^[0-9a-f-]{36}$/i.test(edgeId)){rejected++;continue;}
      const binding=await db.execute(sql`SELECT binding_id FROM retail_camera_edge_bindings WHERE tenant_id=${ctx.tenantId} AND edge_id=${edgeId}::uuid AND closure_id=${p.closureId}::uuid AND site_id=${p.siteId}::uuid AND camera_role=${p.cameraRole} AND state='ACTIVE' LIMIT 1`);
      if(!binding.rows[0]){rejected++;continue;}
      const inserted=await db.execute(sql`INSERT INTO retail_retro_camera_observations (observation_id,tenant_id,recovery_id,closure_id,site_id,camera_role,observation_type,sku_ref,quantity,amount,confidence,occurred_at,evidence_hash,source_event_ref_hash) VALUES (${randomUUID()},${ctx.tenantId},${input.recoveryId}::uuid,${p.closureId}::uuid,${p.siteId}::uuid,${p.cameraRole},${p.observationType},${p.skuRef ?? null},${p.quantity ?? null},${p.amount ?? null},${p.confidence},${p.occurredAt}::timestamptz,${p.evidenceHash.toLowerCase()},${p.sourceEventRefHash.toLowerCase()}) ON CONFLICT (tenant_id,recovery_id,camera_role,observation_type,evidence_hash) DO NOTHING RETURNING observation_id`);
      if(inserted.rows[0]) accepted++;
    }
    if(accepted>0) await db.execute(sql`UPDATE retail_retro_recovery_runs SET state='READY',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid AND state<>'APPLIED'`);
    await audit(ctx,"retail_retro_edge_evidence_collected","retail_retro_recovery",input.recoveryId,{accepted,rejected,mediaStored:false});
    return {recoveryId:input.recoveryId,accepted,rejected,state:accepted>0?"READY" as const:run.state,mediaStored:false};
  }),

  reconcileRetroRecovery: admittedTenantProcedure.input(z.object({ recoveryId:z.string().uuid() })).mutation(async ({ctx,input})=>{
    requireOwner(ctx); const db=await dbOrThrow(); const run=(await db.execute(sql`SELECT recovery_id,closure_id,site_id,from_at,to_at,state FROM retail_retro_recovery_runs WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid LIMIT 1`)).rows[0] as any;
    if(!run) throw new TRPCError({code:"NOT_FOUND",message:"RECOVERY_RUN_NOT_FOUND"}); if(run.state==="APPLIED") throw new TRPCError({code:"PRECONDITION_FAILED",message:"RECOVERY_ALREADY_APPLIED"});
    const rows=(await db.execute(sql`SELECT camera_role,observation_type,sku_ref,quantity::text,amount::text,confidence::text,occurred_at,evidence_hash FROM retail_retro_camera_observations WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid ORDER BY occurred_at ASC`)).rows as any[];
    const bySku=new Map<string,{seen:number;bagged:number;exit:number;confidence:number}>(); let cash:number|null=null,card:number|null=null; let minConfidence=1;
    for(const row of rows){ const conf=Number(row.confidence); minConfidence=Math.min(minConfidence,conf); if(row.observation_type==="CASH_COUNT") cash=Number(row.amount); else if(row.observation_type==="CARD_TOTAL") card=Number(row.amount); else if(row.sku_ref){ const s=bySku.get(row.sku_ref)??{seen:0,bagged:0,exit:0,confidence:1}; const q=Number(row.quantity??0); if(row.observation_type==="ITEM_SEEN")s.seen+=q; if(row.observation_type==="ITEM_BAGGED")s.bagged+=q; if(row.observation_type==="ITEM_EXIT")s.exit+=q; s.confidence=Math.min(s.confidence,conf); bySku.set(row.sku_ref,s); } }
    const prior=(await db.execute(sql`SELECT l.sku_ref,COALESCE(SUM(l.quantity),0)::text AS quantity FROM retail_emergency_sale_lines l JOIN retail_emergency_sales s ON s.tenant_id=l.tenant_id AND s.sale_id=l.sale_id WHERE s.tenant_id=${ctx.tenantId} AND s.status='POSTED' AND s.occurred_at BETWEEN ${run.from_at} AND ${run.to_at} GROUP BY l.sku_ref`)).rows as Array<{sku_ref:string;quantity:string}>; const priorMap=new Map(prior.map(x=>[x.sku_ref,Number(x.quantity)]));
    const issues:string[]=[]; const lines:any[]=[]; let expectedTotal=0,cameraItems=0,recoveredItems=0; let concreteMismatch=false;
    if(bySku.size===0) issues.push("NO_ITEM_CAMERA_EVIDENCE");
    for(const [skuRef,c] of bySku){ cameraItems+=c.exit; if(c.bagged===0||c.exit===0){issues.push(`MISSING_DUAL_CAMERA:${skuRef}`);continue;} if(Math.abs(c.bagged-c.exit)>1e-6){issues.push(`CAMERA_COUNT_MISMATCH:${skuRef}`);concreteMismatch=true;continue;} const matches=await resolveRecoverySku(db,ctx.tenantId,skuRef); if(matches.length!==1){issues.push(`${matches.length===0?"SKU_NOT_FOUND":"SKU_AMBIGUOUS"}:${skuRef}`);continue;} const item=matches[0]!; const unitPrice=Number(item.sell_price); expectedTotal=money(expectedTotal+c.exit*unitPrice); const alreadyPosted=priorMap.get(skuRef)??0; const recoverQuantity=Math.max(0,money(c.exit-alreadyPosted)); recoveredItems+=recoverQuantity; lines.push({skuRef,sector:item.sector,itemId:Number(item.id),itemName:item.name,bagged:c.bagged,exit:c.exit,alreadyPosted,recoverQuantity,unitPrice,confidence:c.confidence}); }
    const observedCash=cash??0,observedCard=card??0,observedTotal=money(observedCash+observedCard); if(cash===null&&card===null) issues.push("MONEY_EVIDENCE_MISSING"); const moneyMismatch=(cash!==null||card!==null)&&Math.abs(expectedTotal-observedTotal)>0.01; if(moneyMismatch){issues.push(`MONEY_MISMATCH:${money(expectedTotal-observedTotal)}`);concreteMismatch=true;} if(rows.length===0) minConfidence=0; if(minConfidence<0.995) issues.push(`CONFIDENCE_BELOW_0_995:${minConfidence.toFixed(4)}`);
    const decision=issues.length===0?"GREEN_VERIFIED":concreteMismatch?"RED_ANOMALY":"REVIEW_REQUIRED"; const evidenceDigest=digest(JSON.stringify({recoveryId:input.recoveryId,rows:rows.map(r=>r.evidence_hash),lines,expectedTotal,observedCash,observedCard,decision})); const detail={lines,issues,pricePolicy:"SELL_PRICE_IS_FINAL_DISPLAY_PRICE",moneyTolerance:0.01,confidenceThreshold:0.995,automaticInventoryApplyAllowed:decision==="GREEN_VERIFIED",fiscalState:"REQUIRES_FISCAL_REVIEW"};
    await db.execute(sql`UPDATE retail_retro_recovery_runs SET state='RECONCILED',expected_sales_total=${expectedTotal},observed_cash_total=${cash},observed_card_total=${card},camera_item_count=${cameraItems},recovered_item_count=${recoveredItems},mismatch_count=${issues.length},evidence_confidence=${minConfidence},decision=${decision},evidence_digest=${evidenceDigest},detail=${JSON.stringify(detail)}::jsonb,updated_at=now() WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid`);
    await audit(ctx,"retail_retro_recovery_reconciled","retail_retro_recovery",input.recoveryId,{decision,issueCount:issues.length,expectedTotal,observedTotal,recoveredItems,evidenceConfidence:minConfidence});
    return {recoveryId:input.recoveryId,decision,issues,expectedTotal,observedCash:cash,observedCard:card,observedTotal,cameraItems,recoveredItems,evidenceConfidence:minConfidence,automaticInventoryApplyAllowed:decision==="GREEN_VERIFIED",fiscalState:"REQUIRES_FISCAL_REVIEW" as const};
  }),

  applyRetroRecovery: admittedTenantProcedure.input(z.object({ recoveryId:z.string().uuid() })).mutation(async ({ctx,input})=>{
    requireOwner(ctx); const db=await dbOrThrow(); const outcome=await db.transaction(async(tx:any)=>{ const run=(await tx.execute(sql`SELECT recovery_id,state,decision,detail FROM retail_retro_recovery_runs WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid FOR UPDATE`)).rows[0] as any; if(!run) throw new TRPCError({code:"NOT_FOUND",message:"RECOVERY_RUN_NOT_FOUND"}); if(run.state==="APPLIED") return {replayed:true,appliedLines:0,appliedQuantity:0}; if(run.state!=="RECONCILED"||run.decision!=="GREEN_VERIFIED") throw new TRPCError({code:"PRECONDITION_FAILED",message:"GREEN_VERIFIED_RECOVERY_REQUIRED"}); const lines=Array.isArray(run.detail?.lines)?run.detail.lines:[]; let appliedLines=0,appliedQuantity=0;
      for(const line of lines){ const q=Number(line.recoverQuantity??0); if(!(q>0))continue; const sector=line.sector as SaleSector; if(!saleSectors.includes(sector)) throw new TRPCError({code:"PRECONDITION_FAILED",message:"RECOVERY_LINE_SECTOR_INVALID"}); const item=await lockStock(tx,ctx.tenantId,sector,Number(line.itemId)); if(!item) throw new TRPCError({code:"NOT_FOUND",message:`RECOVERY_ITEM_NOT_FOUND:${line.skuRef}`}); if(Number(item.quantity)<q) throw new TRPCError({code:"PRECONDITION_FAILED",message:`RECOVERY_STOCK_WOULD_GO_NEGATIVE:${line.skuRef}`}); const before=Number(item.quantity),after=money(before-q),ref=`RETRO:${input.recoveryId}`; if(sector==="inventory"){await tx.execute(sql`UPDATE inventory_items SET quantity=${after},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND id=${item.id}`);await tx.execute(sql`INSERT INTO inventory_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference,notes,created_by,source_sector) VALUES (${ctx.tenantId},${item.id},'adjustment_out',${q},${before},${after},${item.sell_price},${ref},'Camera-evidence retrospective recovery',${ctx.user.openId},'retail_camera_recovery')`);} else if(sector==="grocery"){await tx.execute(sql`UPDATE grocery_items SET quantity=${after},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND id=${item.id}`);await tx.execute(sql`INSERT INTO grocery_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${item.id},'adjustment_out',${q},${before},${after},${item.sell_price},${ref},'Camera-evidence retrospective recovery')`);} else {await tx.execute(sql`UPDATE spare_parts SET quantity=${after},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND id=${item.id}`);await tx.execute(sql`INSERT INTO spare_part_movements (tenant_id,part_id,movement_type,quantity,quantity_before,quantity_after,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${item.id},'adjustment_out',${q},${before},${after},${item.sell_price},${ref},'Camera-evidence retrospective recovery')`);} appliedLines++;appliedQuantity+=q; }
      await tx.execute(sql`UPDATE retail_retro_recovery_runs SET state='APPLIED',applied_at=now(),updated_at=now() WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid`); return {replayed:false,appliedLines,appliedQuantity:money(appliedQuantity)}; }); await audit(ctx,"retail_retro_recovery_applied","retail_retro_recovery",input.recoveryId,{...outcome,fiscalInvoiceCreated:false}); return {...outcome,recoveryId:input.recoveryId,state:"APPLIED" as const,fiscalInvoiceCreated:false,fiscalState:"REQUIRES_FISCAL_REVIEW" as const};
  }),

  getRetroRecovery: admittedTenantProcedure.input(z.object({recoveryId:z.string().uuid()})).query(async({ctx,input})=>{requireOwner(ctx);const db=await dbOrThrow();const run=(await db.execute(sql`SELECT recovery_id,closure_id,site_id,from_at,to_at,requested_days,state,expected_sales_total,observed_cash_total,observed_card_total,camera_item_count,recovered_item_count,mismatch_count,evidence_confidence,decision,evidence_digest,detail,created_at,updated_at,applied_at FROM retail_retro_recovery_runs WHERE tenant_id=${ctx.tenantId} AND recovery_id=${input.recoveryId}::uuid LIMIT 1`)).rows[0];if(!run)throw new TRPCError({code:"NOT_FOUND",message:"RECOVERY_RUN_NOT_FOUND"});return run;}),

  ingestSignal: admittedTenantProcedure.input(z.object({
    closureId: z.string().uuid(), siteId: z.string().uuid(), zoneId: z.string().uuid().optional(), eventType: z.enum(eventTypes), skuRef: z.string().trim().min(1).max(160).optional(), quantity: z.number().finite().nonnegative().optional(), confidence: z.number().min(0).max(1), occurredAt: z.string().datetime(), sourceEvidenceHash: hash64, posEvidenceHash: hash64.optional(), inventoryEvidenceHash: hash64.optional(), subjectRefHash: hash64.optional(), sourceEventRef: z.string().trim().min(1).max(256), obscured: z.boolean().default(false), initialInventoryMode: z.boolean().default(false),
  })).mutation(async ({ctx,input}) => {
    if (forbiddenPayload.test(input.sourceEventRef) || forbiddenPayload.test(input.skuRef || "")) throw new TRPCError({ code: "BAD_REQUEST", message: "VISUAL_METADATA_ONLY_BOUNDARY" });
    if (input.eventType === "ITEM_EXIT" && !input.skuRef) throw new TRPCError({ code: "BAD_REQUEST", message: "ITEM_EXIT_SKU_REQUIRED" });
    const occurredAt = new Date(input.occurredAt); if (occurredAt.getTime() > Date.now() + 300000) throw new TRPCError({ code: "BAD_REQUEST", message: "VISUAL_EVENT_IN_FUTURE" });
    const db = await dbOrThrow(); const eventId = randomUUID(); const eventKey = digest([ctx.tenantId,input.closureId,input.siteId,input.zoneId||"SITE",input.eventType,input.sourceEventRef,input.sourceEvidenceHash].join("|"));
    let state: typeof correlationStates[number] = "REVIEW_REQUIRED"; if (input.obscured) state = "OBSCURED"; else if (input.eventType === "ITEM_EXIT") state = input.posEvidenceHash && input.inventoryEvidenceHash ? "MATCHED" : input.posEvidenceHash ? "UNMATCHED_INVENTORY" : "UNMATCHED_POS"; else if (input.eventType === "ZONE_PRESENCE" || input.eventType === "ACCESS_EVENT") state = "PENDING_QUORUM";
    const inserted = await db.execute(sql`INSERT INTO retail_visual_events (event_id,tenant_id,closure_id,site_id,zone_id,event_key,event_type,sku_ref,quantity,confidence,occurred_at,source_evidence_hash,pos_evidence_hash,inventory_evidence_hash,subject_ref_hash,correlation_status) VALUES (${eventId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,${eventKey},${input.eventType},${input.skuRef ?? null},${input.quantity ?? null},${input.confidence},${input.occurredAt}::timestamptz,${input.sourceEvidenceHash.toLowerCase()},${input.posEvidenceHash?.toLowerCase() ?? null},${input.inventoryEvidenceHash?.toLowerCase() ?? null},${input.subjectRefHash?.toLowerCase() ?? null},${state}) ON CONFLICT (tenant_id,event_key) DO NOTHING RETURNING event_id`);
    const storedId = String((inserted.rows[0] as {event_id?: string}|undefined)?.event_id || eventId); let captureRequestId: string | null = null; let ownerAlertId: string | null = null;
    if (state === "OBSCURED" && input.initialInventoryMode) { const plan=angleFor(state,input.eventType); captureRequestId=randomUUID(); const requestKey=digest([eventKey,plan.purpose,plan.angle,String(plan.seconds)].join("|")); await db.execute(sql`INSERT INTO retail_visual_capture_requests (request_id,tenant_id,closure_id,site_id,zone_id,trigger_event_id,request_key,purpose,angle,duration_seconds,instruction_ar,expires_at) VALUES (${captureRequestId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,${storedId}::uuid,${requestKey},${plan.purpose},${plan.angle},${plan.seconds},${plan.text},now()+interval '30 minutes') ON CONFLICT (tenant_id,request_key) DO NOTHING`); ownerAlertId=randomUUID(); const code="CAMERA_ZONE_OBSCURED",alertKey=digest([eventKey,code].join("|")); await db.execute(sql`INSERT INTO retail_owner_visual_alerts (alert_id,tenant_id,closure_id,site_id,event_id,alert_key,code,severity,detail) VALUES (${ownerAlertId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${storedId}::uuid,${alertKey},${code},'HIGH',jsonb_build_object('skuRef',${input.skuRef ?? null},'quantity',${input.quantity ?? null},'occurredAt',${input.occurredAt},'captureRequestId',${captureRequestId})) ON CONFLICT (tenant_id,alert_key) DO NOTHING`); }
    if (["UNMATCHED_POS","UNMATCHED_INVENTORY"].includes(state)) { ownerAlertId=randomUUID(); const code=state==="UNMATCHED_POS"?"ITEM_EXIT_WITHOUT_POS":"STOCK_MOVEMENT_UNMATCHED",alertKey=digest([eventKey,code].join("|")),visibleAfter=state==="UNMATCHED_POS"?"15 minutes":"24 hours"; await db.execute(sql`INSERT INTO retail_owner_visual_alerts (alert_id,tenant_id,closure_id,site_id,event_id,alert_key,code,severity,detail,visible_after) VALUES (${ownerAlertId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${storedId}::uuid,${alertKey},${code},${state === "UNMATCHED_POS" ? "CRITICAL" : "HIGH"},jsonb_build_object('skuRef',${input.skuRef ?? null},'quantity',${input.quantity ?? null},'occurredAt',${input.occurredAt},'automaticRetry',true),now()+${visibleAfter}::interval) ON CONFLICT (tenant_id,alert_key) DO NOTHING`); }
    await audit(ctx,"retail_visual_signal_ingested","retail_visual_event",storedId,{eventType:input.eventType,correlationStatus:state,captureAutoIssued:Boolean(captureRequestId),ownerAlertCreated:Boolean(ownerAlertId),mediaStored:false}); return {eventId:storedId,correlationStatus:state,captureAutoIssued:Boolean(captureRequestId),ownerAlertCreated:Boolean(ownerAlertId),humanConfirmationRequired:false,mediaStored:false};
  }),

  scheduleInitialInventoryCapture: admittedTenantProcedure.input(z.object({ closureId:z.string().uuid(), inventoryPass:z.union([z.literal(1),z.literal(2)]) })).mutation(async ({ctx,input}) => { requireOwner(ctx); const db=await dbOrThrow(); const prior=await db.execute(sql`SELECT count(DISTINCT inventory_pass)::int AS passes FROM retail_visual_capture_requests WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND capture_phase='INITIAL_INVENTORY'`); if(Number((prior.rows[0] as {passes?:number}|undefined)?.passes||0)>=2) throw new TRPCError({code:"PRECONDITION_FAILED",message:"INITIAL_INVENTORY_CAPTURE_ALREADY_COMPLETE"}); const zones=await db.execute(sql`SELECT site_id,zone_id,zone_ref FROM retail_closure_zones WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND zone_type IN ('AISLE','BAY','SHELF','WAREHOUSE_BIN','BACKROOM')`); let issued=0; for(const row of zones.rows as Array<{site_id:string;zone_id:string;zone_ref:string}>){const key=digest([ctx.tenantId,input.closureId,row.zone_id,"INITIAL_INVENTORY",String(input.inventoryPass)].join("|")),id=randomUUID();const result=await db.execute(sql`INSERT INTO retail_visual_capture_requests (request_id,tenant_id,closure_id,site_id,zone_id,request_key,purpose,angle,duration_seconds,instruction_ar,capture_phase,inventory_pass,expires_at) VALUES (${id},${ctx.tenantId},${input.closureId}::uuid,${row.site_id}::uuid,${row.zone_id}::uuid,${key},'SHELF_COUNT','WIDE',20,${"جرد تأسيسي فقط: صوّر "+row.zone_ref+" بزاوية 360°، ثم وجّه الكاميرا تلقائيًا للموضع المحجوب."},'INITIAL_INVENTORY',${input.inventoryPass},now()+interval '2 hours') ON CONFLICT (tenant_id,request_key) DO NOTHING RETURNING request_id`);if(result.rows[0])issued++;} return {mode:"INITIAL_INVENTORY_ONLY" as const,maximumPasses:2,inventoryPass:input.inventoryPass,requestsIssued:issued,recurringCapture:false,humanDataEntryRequired:false}; }),

  recordGateResult: admittedTenantProcedure.input(z.object({ closureId:z.string().uuid(),eventId:z.string().uuid(),gateNo:z.number().int().min(1).max(7),gateKey:z.enum(["ACQUISITION","IDENTITY_LOCATION","POS_INVOICE","INVENTORY_MOVEMENT","ACCOUNTING_SETTLEMENT","BLIND_DUAL_REVIEW","FINAL_CONTROL"]),lane:z.enum(["SOURCE","RIGHT_BLIND","LEFT_BLIND","CONTROL"]),attempt:z.number().int().min(1).max(7),result:z.enum(["GREEN_VERIFIED","RETRY_REQUIRED","INSUFFICIENT_EVIDENCE","RED_ANOMALY"]),inputDigest:hash64,outputDigest:hash64,report:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),z.null()])), })).mutation(async ({ctx,input})=>{const db=await dbOrThrow();if(input.gateNo===6&&!["RIGHT_BLIND","LEFT_BLIND"].includes(input.lane))throw new TRPCError({code:"BAD_REQUEST",message:"BLIND_GATE_REQUIRES_ISOLATED_LANE"});if(input.gateNo<6&&input.lane!=="SOURCE")throw new TRPCError({code:"BAD_REQUEST",message:"SOURCE_GATE_LANE_REQUIRED"});if(input.gateNo===7&&input.lane!=="CONTROL")throw new TRPCError({code:"BAD_REQUEST",message:"FINAL_GATE_CONTROL_LANE_REQUIRED"});await db.execute(sql`INSERT INTO retail_visual_gate_runs (gate_run_id,tenant_id,closure_id,event_id,gate_no,gate_key,lane,attempt,result,input_digest,output_digest,report) VALUES (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${input.eventId}::uuid,${input.gateNo},${input.gateKey},${input.lane},${input.attempt},${input.result},${input.inputDigest.toLowerCase()},${input.outputDigest.toLowerCase()},${JSON.stringify(input.report)}::jsonb) ON CONFLICT (tenant_id,event_id,gate_no,lane,attempt) DO NOTHING`);return {accepted:true,otherLaneReportExposed:false,ownerAlertCreated:false};}),

  finalizeSevenGates: admittedTenantProcedure.input(z.object({closureId:z.string().uuid(),eventId:z.string().uuid(),attempt:z.number().int().min(1).max(7)})).mutation(async({ctx,input})=>{const db=await dbOrThrow();const rows=await db.execute(sql`SELECT gate_no,lane,result,output_digest FROM retail_visual_gate_runs WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND event_id=${input.eventId}::uuid AND attempt=${input.attempt}`);const runs=rows.rows as Array<{gate_no:number;lane:string;result:string;output_digest:string}>;const sourceGates=[1,2,3,4,5].every(no=>runs.some(r=>Number(r.gate_no)===no&&r.lane==="SOURCE"&&r.result==="GREEN_VERIFIED"));const right=runs.find(r=>Number(r.gate_no)===6&&r.lane==="RIGHT_BLIND"),left=runs.find(r=>Number(r.gate_no)===6&&r.lane==="LEFT_BLIND");const blindMatch=Boolean(right&&left&&right.result==="GREEN_VERIFIED"&&left.result==="GREEN_VERIFIED"&&right.output_digest===left.output_digest);const decision:"GREEN_VERIFIED"|"RETRY_REQUIRED"|"RED_ANOMALY"=sourceGates&&blindMatch?"GREEN_VERIFIED":input.attempt<7?"RETRY_REQUIRED":"RED_ANOMALY";const controlDigest=digest([input.eventId,String(input.attempt),String(sourceGates),right?.output_digest||"",left?.output_digest||"",decision].join("|"));await db.execute(sql`INSERT INTO retail_visual_final_decisions (decision_id,tenant_id,closure_id,event_id,right_report_digest,left_report_digest,control_digest,decision,retry_count,owner_visible,visible_after) VALUES (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${input.eventId}::uuid,${right?.output_digest || digest("MISSING_RIGHT")},${left?.output_digest || digest("MISSING_LEFT")},${controlDigest},${decision},${input.attempt-1},${decision==="RED_ANOMALY"},${decision==="RED_ANOMALY" ? new Date(Date.now()+15*60*1000).toISOString() : null}::timestamptz) ON CONFLICT (tenant_id,event_id) DO UPDATE SET control_digest=EXCLUDED.control_digest,decision=EXCLUDED.decision,retry_count=EXCLUDED.retry_count,owner_visible=EXCLUDED.owner_visible,visible_after=EXCLUDED.visible_after,decided_at=now()`);return {decision,automaticRetry:decision==="RETRY_REQUIRED",nextAttempt:decision==="RETRY_REQUIRED"?input.attempt+1:null,ownerVisible:decision==="RED_ANOMALY",greenVerified:decision==="GREEN_VERIFIED"};}),

  ownerAlerts: admittedTenantProcedure.input(z.object({closureId:z.string().uuid(),status:z.enum(["OPEN","CORRELATED","RESOLVED","DISMISSED_WITH_EVIDENCE"]).default("OPEN")})).query(async({ctx,input})=>{requireOwner(ctx);const db=await dbOrThrow();return (await db.execute(sql`SELECT alert_id,site_id,code,severity,detail,status,created_at,resolved_at FROM retail_owner_visual_alerts WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status=${input.status} AND visible_after <= now() AND (snoozed_until IS NULL OR snoozed_until <= now()) ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,created_at DESC LIMIT 1000`)).rows;}),
  captureQueue: admittedTenantProcedure.input(z.object({closureId:z.string().uuid()})).query(async({ctx,input})=>{requireOwner(ctx);const db=await dbOrThrow();return (await db.execute(sql`SELECT request_id,site_id,zone_id,purpose,angle,duration_seconds,instruction_ar,status,expires_at,created_at FROM retail_visual_capture_requests WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status IN ('AUTO_ISSUED','DELIVERED','EVIDENCE_RECEIVED') ORDER BY created_at DESC LIMIT 1000`)).rows;}),
});
