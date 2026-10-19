import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  PrefillInventoryTransitionError,
  decidePrefillInventoryCreation,
  inventoryItemIdFromResultReference,
  inventoryItemResultReference,
  isStoredPrefillItemDraft,
} from "../onboarding/prefillInventory";

async function query<T>(statement: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  const result = await db.execute(statement);
  return result.rows as T[];
}

async function assertSite(tenantId:string,siteId:number|undefined) {
 if(siteId == null)return;
 const result=await query(sql`SELECT id FROM branches WHERE tenant_id=${tenantId} AND id=${siteId} AND is_active=true`);
 if(!result.length)throw new TRPCError({code:"NOT_FOUND",message:"SITE_NOT_FOUND_IN_TENANT"});
}

const inventoryProcedure = admittedEnterpriseProcedure("inventory", "inventory");

const stockMovement = z.enum(["purchase", "sale", "return", "waste", "damage", "adjustment_in", "adjustment_out", "transfer_in", "transfer_out"]);

function delta(type: z.infer<typeof stockMovement>, qty: number) {
  return ["sale", "waste", "damage", "adjustment_out", "transfer_out"].includes(type) ? -qty : qty;
}

export const inventoryRouter = router({
  readiness: inventoryProcedure.query(async ({ ctx }) => {
    const [state] = await query<{ inventory: boolean; spareParts: boolean; grocery: boolean }>(sql`
      SELECT
        to_regclass('public.inventory_items') IS NOT NULL AS inventory,
        to_regclass('public.spare_parts') IS NOT NULL AS "spareParts",
        to_regclass('public.grocery_items') IS NOT NULL AS grocery
    `);
    return { tenantId: ctx.tenantId, ...state };
  }),

  listWarehouses: inventoryProcedure.query(({ ctx }) => query(sql`
    SELECT id, code, name, location, address, capacity, branch_id, is_active
    FROM warehouses WHERE tenant_id=${ctx.tenantId} AND is_active=true ORDER BY name
  `)),

  // The inventory screen calls getStats, listMovements and addMovement. None of
  // them existed, so the sector page could not compile and therefore could never
  // deploy: typecheck is a gate the canonical pipeline runs before publishing.
  // These are the same isolated queries the page needs, filtered by ctx.tenantId
  // like every other read here, not renamed shims.
  getStats: inventoryProcedure.query(async ({ ctx }) => {
    const [result] = await query<Record<string, unknown>>(sql`
      SELECT
        count(*)::int                                                                     AS sku_count,
        coalesce(sum(quantity),0)::text                                                   AS total_quantity,
        coalesce(sum(quantity*unit_cost),0)::text                                         AS inventory_value,
        count(*) FILTER (WHERE quantity <= greatest(min_quantity,reorder_point))::int      AS low_stock_count,
        count(*) FILTER (WHERE quantity <= 0)::int                                        AS out_of_stock_count,
        (SELECT count(*)::int FROM warehouses w WHERE w.tenant_id=${ctx.tenantId} AND w.is_active=true) AS warehouse_count
      FROM inventory_items WHERE tenant_id=${ctx.tenantId} AND is_active=true
    `);
    return result;
  }),

  listMovements: inventoryProcedure.input(z.object({
    itemId: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(200).default(50),
  })).query(({ ctx, input }) => query(sql`
    SELECT m.id, m.item_id, m.movement_type, m.quantity::text AS quantity,
           m.tenant_id, m.tenant_id AS organization_id, m.branch_id AS site_id, m.user_id, m.source_sector AS source, m.reference AS reference_id, m.reference, m.notes, m.created_by, m.created_at, i.name AS item_name, i.sku AS item_sku
    FROM inventory_movements m
    JOIN inventory_items i ON i.id=m.item_id AND i.tenant_id=m.tenant_id
    WHERE m.tenant_id=${ctx.tenantId}
      AND (${input.itemId ?? null}::int IS NULL OR m.item_id=${input.itemId ?? null})
    ORDER BY m.created_at DESC, m.id DESC LIMIT ${input.limit}
  `)),

  createWarehouse: inventoryProcedure.input(z.object({
    name: z.string().min(2).max(128), code: z.string().min(1).max(64),
    address: z.string().max(1000).optional(), capacity: z.number().nonnegative().optional(), branchId: z.number().int().positive().optional(),
  })).mutation(async ({ ctx, input }) => {
    await assertSite(ctx.tenantId,input.branchId);
    const result = await query<{ id: number }>(sql`
      INSERT INTO warehouses (tenant_id,name,code,address,capacity,branch_id)
      VALUES (${ctx.tenantId},${input.name},${input.code},${input.address ?? null},${input.capacity ?? null},${input.branchId ?? null}) RETURNING id
    `);
    return result[0];
  }),

  listItems: inventoryProcedure.input(z.object({
    warehouseId: z.number().int().positive().optional(), search: z.string().max(120).default(""), lowStock: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(100),
  })).query(({ ctx, input }) => query(sql`
    SELECT i.*, w.name AS warehouse_name
    FROM inventory_items i LEFT JOIN warehouses w ON w.id=i.warehouse_id AND w.tenant_id=i.tenant_id
    WHERE i.tenant_id=${ctx.tenantId} AND i.is_active=true
      AND (${input.warehouseId ?? null}::int IS NULL OR i.warehouse_id=${input.warehouseId ?? null})
      AND (${input.search}='' OR i.name ILIKE ${`%${input.search}%`} OR coalesce(i.sku,'') ILIKE ${`%${input.search}%`} OR coalesce(i.barcode,'') ILIKE ${`%${input.search}%`})
      AND (${input.lowStock}=false OR i.quantity <= greatest(i.min_quantity,i.reorder_point))
    ORDER BY i.name LIMIT ${input.limit}
  `)),

  createItem: inventoryProcedure.input(z.object({
    warehouseId: z.number().int().positive().optional(), branchId: z.number().int().positive().optional(), sku: z.string().min(1).max(64), barcode: z.string().max(64).optional(),
    name: z.string().min(2).max(256), category: z.string().max(64).optional(), unit: z.string().max(32).default("piece"),
    quantity: z.number().nonnegative().default(0), minQuantity: z.number().nonnegative().default(0), reorderPoint: z.number().nonnegative().default(0),
    unitCost: z.number().nonnegative().default(0), sellPrice: z.number().nonnegative().default(0), vatRate: z.number().min(0).max(100).default(15),
  })).mutation(async ({ ctx, input }) => {
    await assertSite(ctx.tenantId,input.branchId);
    const result = await query<{ id: number }>(sql`
      INSERT INTO inventory_items (tenant_id,warehouse_id,branch_id,sku,barcode,name,category,unit,quantity,min_quantity,reorder_point,unit_cost,sell_price,vat_rate)
      SELECT ${ctx.tenantId},${input.warehouseId ?? null},${input.branchId ?? null},${input.sku},${input.barcode ?? null},${input.name},${input.category ?? null},${input.unit},${input.quantity},${input.minQuantity},${input.reorderPoint},${input.unitCost},${input.sellPrice},${input.vatRate}
      WHERE ${input.warehouseId ?? null}::int IS NULL
         OR EXISTS (
           SELECT 1 FROM warehouses
           WHERE id=${input.warehouseId ?? null} AND tenant_id=${ctx.tenantId}
         )
      RETURNING id
    `);
    if (!result[0]) {
      throw new TRPCError({ code: "NOT_FOUND", message: "WAREHOUSE_NOT_FOUND_IN_TENANT" });
    }
    return result[0];
  }),

  /**
   * Consumes one owner-approved onboarding draft into the canonical inventory table.
   * The existing prefill result_reference is the durable one-effect receipt.
   * Initial quantity/prices are zero; no movement or accounting record is created.
   */
  createItemFromApprovedPrefill: inventoryProcedure.input(z.object({
    requestId: z.string().uuid(),
    sku: z.string().trim().min(1).max(64),
    category: z.string().trim().max(64).optional(),
    unit: z.string().trim().min(1).max(32).default("piece"),
  })).mutation(async ({ ctx, input }) => {
    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
    }
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
    return db.transaction(async tx => {
      const locked = await tx.execute(sql`
        SELECT request_id, status, result_reference
        FROM business_prefill_requests
        WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId}::uuid
        FOR UPDATE
      `);
      const request = locked.rows[0] as {
        request_id?: unknown; status?: unknown; result_reference?: unknown;
      } | undefined;
      if (!request?.request_id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "PREFILL_REQUEST_NOT_FOUND" });
      }
      const evidence = await tx.execute(sql`
        SELECT detail -> 'itemDraft' AS item_draft
        FROM business_onboarding_audit_log
        WHERE tenant_id=${ctx.tenantId}
          AND action='BUSINESS_PREFILL_REQUESTED'
          AND subject_ref=${input.requestId}
        ORDER BY id ASC
        LIMIT 1
      `);
      const rawDraft = (evidence.rows[0] as { item_draft?: unknown } | undefined)?.item_draft;
      const itemDraft = isStoredPrefillItemDraft(rawDraft) ? {
        displayName: rawDraft.displayName.trim(),
        labelColor: rawDraft.labelColor,
      } : null;
      const resultReference = request.result_reference == null ? null : String(request.result_reference);
      let referencedItemId: number | null = null;
      try {
        referencedItemId = inventoryItemIdFromResultReference(resultReference);
      } catch (error) {
        if (error instanceof PrefillInventoryTransitionError) {
          throw new TRPCError({ code: "CONFLICT", message: error.code });
        }
        throw error;
      }
      let existingItem: { id: number; sku: string | null; name: string; quantity: unknown } | null = null;
      if (referencedItemId !== null) {
        const existing = await tx.execute(sql`
          SELECT id, sku, name, quantity
          FROM inventory_items
          WHERE tenant_id=${ctx.tenantId} AND id=${referencedItemId}
          LIMIT 1
        `);
        existingItem = existing.rows[0] as typeof existingItem;
      }
      let plan;
      try {
        plan = decidePrefillInventoryCreation({
          status: String(request.status),
          hasItemDraft: Boolean(itemDraft),
          resultReference,
          requestedSku: input.sku,
          existingItem,
        });
      } catch (error) {
        if (error instanceof PrefillInventoryTransitionError) {
          throw new TRPCError({
            code: error.code === "PREFILL_ITEM_CREATION_CONFLICT" ||
              error.code === "PREFILL_ITEM_RESULT_REFERENCE_INVALID" ? "CONFLICT" : "PRECONDITION_FAILED",
            message: error.code,
          });
        }
        throw error;
      }
      if (plan.action === "REUSE" && existingItem) {
        return {
          requestId: input.requestId,
          itemId: existingItem.id,
          sku: existingItem.sku,
          name: existingItem.name,
          quantity: String(existingItem.quantity),
          resultReference,
          reused: true,
          stockMovementCreated: false,
          accountingEntryCreated: false,
        };
      }

      const inserted = await tx.execute(sql`
        INSERT INTO inventory_items
          (tenant_id, sku, name, category, unit, quantity, min_quantity, reorder_point, unit_cost, sell_price, vat_rate)
        VALUES
          (${ctx.tenantId}, ${input.sku}, ${itemDraft!.displayName}, ${input.category ?? null},
           ${input.unit}, 0, 0, 0, 0, 0, 15)
        ON CONFLICT (tenant_id, sku) WHERE sku IS NOT NULL DO NOTHING
        RETURNING id, sku, name, quantity
      `);
      const item = inserted.rows[0] as {
        id?: unknown; sku?: unknown; name?: unknown; quantity?: unknown;
      } | undefined;
      if (!item?.id) {
        throw new TRPCError({ code: "CONFLICT", message: "INVENTORY_SKU_ALREADY_EXISTS" });
      }
      const itemId = Number(item.id);
      const newReference = inventoryItemResultReference(itemId);
      const attached = await tx.execute(sql`
        UPDATE business_prefill_requests
        SET result_reference=${newReference}, updated_at=now()
        WHERE tenant_id=${ctx.tenantId}
          AND request_id=${input.requestId}::uuid
          AND result_reference IS NULL
        RETURNING request_id
      `);
      if (attached.rows.length !== 1) {
        throw new TRPCError({ code: "CONFLICT", message: "PREFILL_ITEM_RESULT_ALREADY_ATTACHED" });
      }
      await tx.execute(sql`
        INSERT INTO business_onboarding_audit_log
          (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
        VALUES
          (${ctx.tenantId}, 'PREFILL_INVENTORY_ITEM_CREATED', ${ctx.user.id}, ${randomUUID()},
           'PREFILL_REQUEST', ${input.requestId},
           ${JSON.stringify({
             itemId,
             sku: input.sku,
             itemDraft,
             resultReference: newReference,
             quantity: 0,
             stockMovementCreated: false,
             accountingEntryCreated: false,
           })}::jsonb)
      `);
      return {
        requestId: input.requestId,
        itemId,
        sku: String(item.sku),
        name: String(item.name),
        quantity: String(item.quantity),
        resultReference: newReference,
        reused: false,
        stockMovementCreated: false,
        accountingEntryCreated: false,
      };
    });
  }),

  summary: inventoryProcedure.query(async ({ ctx }) => {
    const [result] = await query(sql`
      SELECT count(*)::int AS sku_count, coalesce(sum(quantity),0)::text AS total_quantity,
        coalesce(sum(quantity*unit_cost),0)::text AS inventory_value,
        count(*) FILTER (WHERE quantity<=greatest(min_quantity,reorder_point))::int AS low_stock_count
      FROM inventory_items WHERE tenant_id=${ctx.tenantId} AND is_active=true
    `);
    return result;
  }),

  listDeadStock: inventoryProcedure.input(z.object({
    inactiveDays: z.number().int().min(30).max(730).default(90),
    limit: z.number().int().min(1).max(200).default(100),
  })).query(({ ctx, input }) => query(sql`
    SELECT
      i.id, i.sku, i.name, i.quantity::text AS quantity, i.unit_cost::text AS unit_cost,
      i.sell_price::text AS sell_price, w.name AS warehouse_name,
      COALESCE(MAX(m.created_at), i.created_at) AS last_movement_at,
      EXTRACT(DAY FROM (now() - COALESCE(MAX(m.created_at), i.created_at)))::int AS inactive_days,
      (i.quantity * i.unit_cost)::text AS inventory_value
    FROM inventory_items i
    LEFT JOIN inventory_movements m ON m.tenant_id=i.tenant_id AND m.item_id=i.id
    LEFT JOIN warehouses w ON w.tenant_id=i.tenant_id AND w.id=i.warehouse_id
    WHERE i.tenant_id=${ctx.tenantId} AND i.is_active=true AND i.quantity>0
    GROUP BY i.id,i.sku,i.name,i.quantity,i.unit_cost,i.sell_price,w.name,i.created_at
    HAVING COALESCE(MAX(m.created_at), i.created_at) <= now() - (${input.inactiveDays}::int * interval '1 day')
    ORDER BY inactive_days DESC, (i.quantity * i.unit_cost) DESC
    LIMIT ${input.limit}
  `)),

  listSpareParts: inventoryProcedure.input(z.object({ search: z.string().max(120).default(""), lowStock: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(100), offset: z.number().int().min(0).max(1000000).default(0) })).query(({ ctx, input }) => query(sql`
    SELECT * FROM spare_parts WHERE tenant_id=${ctx.tenantId} AND is_active=true
      AND (${input.search}='' OR name ILIKE ${`%${input.search}%`} OR sku ILIKE ${`%${input.search}%`} OR coalesce(original_part_number,'') ILIKE ${`%${input.search}%`})
      AND (${input.lowStock}=false OR quantity<=greatest(min_quantity,reorder_point)) ORDER BY name, id LIMIT ${input.limit} OFFSET ${input.offset}
  `)),

  createSparePart: inventoryProcedure.input(z.object({
    sku:z.string().min(1).max(50), barcode:z.string().max(50).optional(), name:z.string().min(2).max(255), originalPartNumber:z.string().max(100).optional(), alternatePartNumber:z.string().max(100).optional(),
    brand:z.string().max(100).optional(), category:z.string().max(100).optional(), compatibleMake:z.string().max(100).optional(), compatibleModel:z.string().max(100).optional(), compatibleEngine:z.string().max(100).optional(),
    costPrice:z.number().nonnegative().default(0), sellPrice:z.number().nonnegative().default(0), vatRate:z.number().min(0).max(100).default(15), minQuantity:z.number().int().nonnegative().default(0), reorderPoint:z.number().int().nonnegative().default(0),
  })).mutation(async ({ ctx,input }) => {
    const result=await query<{id:number}>(sql`INSERT INTO spare_parts (tenant_id,sku,barcode,name,original_part_number,alternate_part_number,brand,category,compatible_make,compatible_model,compatible_engine,cost_price,sell_price,vat_rate,min_quantity,reorder_point)
      VALUES (${ctx.tenantId},${input.sku.trim()},${input.barcode??null},${input.name.trim()},${input.originalPartNumber??null},${input.alternatePartNumber??null},${input.brand??null},${input.category??null},${input.compatibleMake??null},${input.compatibleModel??null},${input.compatibleEngine??null},${input.costPrice},${input.sellPrice},${input.vatRate},${input.minQuantity},${input.reorderPoint})
      ON CONFLICT (tenant_id, sku) DO NOTHING RETURNING id`);
    if (!result[0]) throw new TRPCError({ code: "CONFLICT", message: "رقم الصنف موجود مسبقًا في هذا الحساب" });
    return result[0];
  }),

  sparePartsSummary: inventoryProcedure.query(async ({ctx}) => (await query(sql`SELECT count(*)::int AS sku_count,coalesce(sum(quantity),0)::int AS total_quantity,coalesce(sum(quantity*cost_price),0)::text AS inventory_value,count(*) FILTER(WHERE quantity<=greatest(min_quantity,reorder_point))::int AS low_stock_count FROM spare_parts WHERE tenant_id=${ctx.tenantId} AND is_active=true`))[0]),

  listSparePartMovements: inventoryProcedure.input(z.object({
    partId: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(200).default(50),
    offset: z.number().int().min(0).max(1_000_000).default(0),
  })).query(async ({ ctx, input }) => {
    const movements = await query(sql`
      SELECT
        m.id,
        m.part_id AS "partId",
        m.movement_type AS "movementType",
        m.quantity,
        m.unit_cost AS "unitCost",
        m.unit_price AS "unitPrice",
        m.reference_number AS "referenceNumber",
        m.notes,
        m.created_at AS "createdAt",
        p.name AS "partName",
        p.sku AS "partNumber"
      FROM spare_part_movements m
      JOIN spare_parts p
        ON p.id = m.part_id
       AND p.tenant_id = m.tenant_id
      WHERE m.tenant_id = ${ctx.tenantId}
        AND (${input.partId ?? null}::int IS NULL OR m.part_id = ${input.partId ?? null})
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ${input.limit} OFFSET ${input.offset}
    `);
    const [count] = await query<{ total: number }>(sql`
      SELECT count(*)::int AS total
      FROM spare_part_movements m
      JOIN spare_parts p
        ON p.id = m.part_id
       AND p.tenant_id = m.tenant_id
      WHERE m.tenant_id = ${ctx.tenantId}
        AND (${input.partId ?? null}::int IS NULL OR m.part_id = ${input.partId ?? null})
    `);
    return { movements, total: Number(count?.total ?? 0) };
  }),

  listGroceryItems: inventoryProcedure.input(z.object({ search:z.string().max(120).default(""), lowStock:z.boolean().default(false), expiring:z.boolean().default(false), limit:z.number().int().min(1).max(200).default(100) })).query(({ctx,input}) => query(sql`
    SELECT * FROM grocery_items WHERE tenant_id=${ctx.tenantId} AND is_active=true
      AND (${input.search}='' OR name ILIKE ${`%${input.search}%`} OR barcode ILIKE ${`%${input.search}%`} OR coalesce(plu,'') ILIKE ${`%${input.search}%`})
      AND (${input.lowStock}=false OR quantity<=greatest(min_quantity,reorder_point))
      AND (${input.expiring}=false OR (expiry_date IS NOT NULL AND expiry_date<=current_date+expiry_alert_days)) ORDER BY name LIMIT ${input.limit}
  `)),

  createGroceryItem: inventoryProcedure.input(z.object({
    barcode:z.string().min(1).max(50), plu:z.string().max(20).optional(), name:z.string().min(2).max(255), category:z.string().max(100).optional(), unit:z.enum(["piece","kg","liter","box","pack"]).default("piece"),
    costPrice:z.number().nonnegative().default(0), sellPrice:z.number().nonnegative().default(0), vatRate:z.number().min(0).max(100).default(15), minQuantity:z.number().int().nonnegative().default(0), reorderPoint:z.number().int().nonnegative().default(0), batchNumber:z.string().max(100).optional(), expiryDate:z.string().date().optional(), expiryAlertDays:z.number().int().nonnegative().max(3650).default(30),
  })).mutation(async ({ctx,input}) => {
    const result=await query<{id:number}>(sql`INSERT INTO grocery_items (tenant_id,barcode,plu,name,category,unit,cost_price,sell_price,vat_rate,min_quantity,reorder_point,batch_number,expiry_date,expiry_alert_days)
      VALUES (${ctx.tenantId},${input.barcode},${input.plu??null},${input.name},${input.category??null},${input.unit},${input.costPrice},${input.sellPrice},${input.vatRate},${input.minQuantity},${input.reorderPoint},${input.batchNumber??null},${input.expiryDate??null}::date,${input.expiryAlertDays}) RETURNING id`);
    return result[0];
  }),

  grocerySummary: inventoryProcedure.query(async ({ctx}) => (await query(sql`SELECT count(*)::int AS sku_count,coalesce(sum(quantity),0)::int AS total_quantity,coalesce(sum(quantity*cost_price),0)::text AS inventory_value,count(*) FILTER(WHERE quantity<=greatest(min_quantity,reorder_point))::int AS low_stock_count,count(*) FILTER(WHERE expiry_date IS NOT NULL AND expiry_date<=current_date+expiry_alert_days)::int AS expiring_count FROM grocery_items WHERE tenant_id=${ctx.tenantId} AND is_active=true`))[0]),

  moveStock: inventoryProcedure.input(z.object({ sector:z.enum(["inventory","spare_parts","grocery"]), itemId:z.number().int().positive(), type:stockMovement, quantity:z.number().int().positive(), expectedQuantity:z.number().nonnegative().optional(), unitCost:z.number().nonnegative().optional(), unitPrice:z.number().nonnegative().optional(), reference:z.string().max(50).optional(), notes:z.string().max(1000).optional() })).mutation(async ({ctx,input}) => {
    const db=await getDb(); if(!db) throw new TRPCError({code:"SERVICE_UNAVAILABLE",message:"DATABASE_UNAVAILABLE"});
    return db.transaction(async tx=>{
      const movementDelta=delta(input.type,input.quantity);
      const updated = input.sector === "inventory"
        ? await tx.execute(sql`UPDATE inventory_items SET quantity=quantity+${movementDelta}, updated_at=now() WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId} AND quantity+${movementDelta}>=0 AND (${input.expectedQuantity ?? null}::numeric IS NULL OR quantity=${input.expectedQuantity ?? null}) RETURNING (quantity-${movementDelta})::numeric AS quantity_before, quantity::numeric AS quantity_after`)
        : input.sector === "spare_parts"
          ? await tx.execute(sql`UPDATE spare_parts SET quantity=quantity+${movementDelta}, updated_at=${Date.now()} WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId} AND quantity+${movementDelta}>=0 AND (${input.expectedQuantity ?? null}::numeric IS NULL OR quantity=${input.expectedQuantity ?? null}) RETURNING (quantity-${movementDelta})::numeric AS quantity_before, quantity::numeric AS quantity_after`)
          : await tx.execute(sql`UPDATE grocery_items SET quantity=quantity+${movementDelta}, updated_at=${Date.now()} WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId} AND quantity+${movementDelta}>=0 AND (${input.expectedQuantity ?? null}::numeric IS NULL OR quantity=${input.expectedQuantity ?? null}) RETURNING (quantity-${movementDelta})::numeric AS quantity_before, quantity::numeric AS quantity_after`);
      if(updated.rows.length!==1){
        const existing = input.sector === "inventory"
          ? await tx.execute(sql`SELECT 1 FROM inventory_items WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId}`)
          : input.sector === "spare_parts"
            ? await tx.execute(sql`SELECT 1 FROM spare_parts WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId}`)
            : await tx.execute(sql`SELECT 1 FROM grocery_items WHERE id=${input.itemId} AND tenant_id=${ctx.tenantId}`);
        if(existing.rows.length!==1) throw new TRPCError({code:"NOT_FOUND",message:"ITEM_NOT_FOUND"});
        if(input.expectedQuantity !== undefined) throw new TRPCError({code:"CONFLICT",message:"STOCK_CHANGED_REFRESH_COUNT"});
        throw new TRPCError({code:"BAD_REQUEST",message:"INSUFFICIENT_STOCK"});
      }
      const before=Number(updated.rows[0].quantity_before??0); const after=Number(updated.rows[0].quantity_after??0);
      if(input.sector==="inventory") await tx.execute(sql`INSERT INTO inventory_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_cost,unit_price,reference,notes,created_by,source_sector,branch_id,user_id) VALUES (${ctx.tenantId},${input.itemId},${input.type},${input.quantity},${before},${after},${input.unitCost??null},${input.unitPrice??null},${input.reference??null},${input.notes??null},${ctx.user.openId},'inventory',(SELECT COALESCE(i.branch_id,w.branch_id) FROM inventory_items i LEFT JOIN warehouses w ON w.id=i.warehouse_id AND w.tenant_id=i.tenant_id WHERE i.id=${input.itemId} AND i.tenant_id=${ctx.tenantId}),${ctx.user.id})`);
      if(input.sector==="spare_parts") await tx.execute(sql`INSERT INTO spare_part_movements (tenant_id,part_id,movement_type,quantity,quantity_before,quantity_after,unit_cost,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${input.itemId},${input.type},${input.quantity},${before},${after},${input.unitCost??null},${input.unitPrice??null},${input.reference??null},${input.notes??null})`);
      if(input.sector==="grocery") await tx.execute(sql`INSERT INTO grocery_movements (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,unit_cost,unit_price,reference_number,notes) VALUES (${ctx.tenantId},${input.itemId},${input.type},${input.quantity},${before},${after},${input.unitCost??null},${input.unitPrice??null},${input.reference??null},${input.notes??null})`);
      return {sector:input.sector,itemId:input.itemId,quantityBefore:before,quantityAfter:after};
    });
  }),
});