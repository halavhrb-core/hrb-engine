import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import { admittedTenantProcedure, router } from "../_core/trpc";

const movementType = z.enum([
  "purchase",
  "sale",
  "return_purchase",
  "return_sale",
  "return",
  "waste",
  "damage",
  "adjustment_in",
  "adjustment_out",
  "transfer_in",
  "transfer_out",
]);

const sector = z.enum(["inventory", "spare_parts", "grocery"]);
type Sector = z.infer<typeof sector>;

function identifierFor(s: Sector) {
  if (s === "spare_parts") return { table: "spare_parts", movement: "spare_part_movements" } as const;
  if (s === "grocery") return { table: "grocery_items", movement: "grocery_movements" } as const;
  return { table: "inventory_items", movement: "inventory_movements" } as const;
}

function deltaFor(type: z.infer<typeof movementType>, quantity: number) {
  return ["sale", "waste", "damage", "adjustment_out", "transfer_out", "return_purchase"].includes(type)
    ? -quantity
    : quantity;
}

async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  const result = await db.execute(query);
  return result.rows as T[];
}

export const sectorOperationsRouter = router({
  readiness: admittedTenantProcedure.query(async ({ ctx }) => {
    const result = await rows<{ spare_parts: boolean; grocery_items: boolean; inventory_items: boolean }>(sql`
      SELECT
        to_regclass('public.spare_parts') IS NOT NULL AS spare_parts,
        to_regclass('public.grocery_items') IS NOT NULL AS grocery_items,
        to_regclass('public.inventory_items') IS NOT NULL AS inventory_items
    `);
    return { tenantId: ctx.tenantId, sectors: result[0] };
  }),

  inventorySummary: admittedTenantProcedure.query(async ({ ctx }) => {
    const [summary] = await rows<{
      sku_count: number;
      total_quantity: string;
      inventory_value: string;
      low_stock_count: number;
    }>(sql`
      SELECT
        count(*)::int AS sku_count,
        coalesce(sum(quantity), 0)::text AS total_quantity,
        coalesce(sum(quantity * unit_cost), 0)::text AS inventory_value,
        count(*) FILTER (WHERE quantity <= greatest(min_quantity, reorder_point))::int AS low_stock_count
      FROM inventory_items
      WHERE tenant_id = ${ctx.tenantId} AND is_active = true
    `);
    return summary;
  }),

  sparePartsSummary: admittedTenantProcedure.query(async ({ ctx }) => {
    const [summary] = await rows<{
      sku_count: number;
      total_quantity: number;
      inventory_value: string;
      low_stock_count: number;
    }>(sql`
      SELECT
        count(*)::int AS sku_count,
        coalesce(sum(quantity), 0)::int AS total_quantity,
        coalesce(sum(quantity * cost_price), 0)::text AS inventory_value,
        count(*) FILTER (WHERE quantity <= greatest(min_quantity, reorder_point))::int AS low_stock_count
      FROM spare_parts
      WHERE tenant_id = ${ctx.tenantId} AND is_active = true
    `);
    return summary;
  }),

  grocerySummary: admittedTenantProcedure.query(async ({ ctx }) => {
    const [summary] = await rows<{
      sku_count: number;
      total_quantity: number;
      inventory_value: string;
      low_stock_count: number;
      expiring_count: number;
    }>(sql`
      SELECT
        count(*)::int AS sku_count,
        coalesce(sum(quantity), 0)::int AS total_quantity,
        coalesce(sum(quantity * cost_price), 0)::text AS inventory_value,
        count(*) FILTER (WHERE quantity <= greatest(min_quantity, reorder_point))::int AS low_stock_count,
        count(*) FILTER (
          WHERE expiry_date IS NOT NULL
            AND expiry_date <= current_date + expiry_alert_days
        )::int AS expiring_count
      FROM grocery_items
      WHERE tenant_id = ${ctx.tenantId} AND is_active = true
    `);
    return summary;
  }),

  listSpareParts: admittedTenantProcedure
    .input(z.object({ search: z.string().max(120).default(""), lowStock: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(50) }))
    .query(async ({ ctx, input }) => rows(sql`
      SELECT id, sku, barcode, original_part_number, alternate_part_number, name, name_en,
             brand, category, compatible_make, compatible_model, compatible_year_from,
             compatible_year_to, compatible_engine, cost_price, sell_price, vat_rate,
             warehouse_id, branch_id, quantity, min_quantity, reorder_point, serial_number,
             batch_number, warranty_months, supplier_id, is_active, created_at, updated_at
      FROM spare_parts
      WHERE tenant_id = ${ctx.tenantId}
        AND is_active = true
        AND (${input.search} = '' OR name ILIKE ${`%${input.search}%`} OR sku ILIKE ${`%${input.search}%`} OR coalesce(original_part_number, '') ILIKE ${`%${input.search}%`})
        AND (${input.lowStock} = false OR quantity <= greatest(min_quantity, reorder_point))
      ORDER BY name, sku
      LIMIT ${input.limit}
    `)),

  createSparePart: admittedTenantProcedure
    .input(z.object({
      sku: z.string().min(1).max(50), barcode: z.string().max(50).optional(), name: z.string().min(2).max(255),
      nameEn: z.string().max(255).optional(), originalPartNumber: z.string().max(100).optional(), alternatePartNumber: z.string().max(100).optional(),
      brand: z.string().max(100).optional(), category: z.string().max(100).optional(), compatibleMake: z.string().max(100).optional(),
      compatibleModel: z.string().max(100).optional(), compatibleYearFrom: z.number().int().min(1900).max(2200).optional(), compatibleYearTo: z.number().int().min(1900).max(2200).optional(),
      compatibleEngine: z.string().max(100).optional(), costPrice: z.number().nonnegative().default(0), sellPrice: z.number().nonnegative().default(0),
      vatRate: z.number().min(0).max(100).default(15), warehouseId: z.number().int().positive().optional(), branchId: z.number().int().positive().optional(),
      minQuantity: z.number().int().nonnegative().default(0), reorderPoint: z.number().int().nonnegative().default(0), warrantyMonths: z.number().int().nonnegative().default(0),
      supplierId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const created = await rows<{ id: number }>(sql`
        INSERT INTO spare_parts (
          tenant_id, sku, barcode, original_part_number, alternate_part_number, name, name_en, brand, category,
          compatible_make, compatible_model, compatible_year_from, compatible_year_to, compatible_engine,
          cost_price, sell_price, vat_rate, warehouse_id, branch_id, min_quantity, reorder_point, warranty_months, supplier_id
        ) VALUES (
          ${ctx.tenantId}, ${input.sku}, ${input.barcode ?? null}, ${input.originalPartNumber ?? null}, ${input.alternatePartNumber ?? null},
          ${input.name}, ${input.nameEn ?? null}, ${input.brand ?? null}, ${input.category ?? null}, ${input.compatibleMake ?? null},
          ${input.compatibleModel ?? null}, ${input.compatibleYearFrom ?? null}, ${input.compatibleYearTo ?? null}, ${input.compatibleEngine ?? null},
          ${input.costPrice}, ${input.sellPrice}, ${input.vatRate}, ${input.warehouseId ?? null}, ${input.branchId ?? null},
          ${input.minQuantity}, ${input.reorderPoint}, ${input.warrantyMonths}, ${input.supplierId ?? null}
        ) RETURNING id
      `);
      return created[0];
    }),

  listGroceryItems: admittedTenantProcedure
    .input(z.object({ search: z.string().max(120).default(""), lowStock: z.boolean().default(false), expiring: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(50) }))
    .query(async ({ ctx, input }) => rows(sql`
      SELECT id, barcode, plu, name, name_en, category, unit, weight, cost_price, sell_price,
             vat_rate, quantity, min_quantity, reorder_point, batch_number, expiry_date,
             expiry_alert_days, warehouse_id, branch_id, supplier_id, is_active, created_at, updated_at
      FROM grocery_items
      WHERE tenant_id = ${ctx.tenantId}
        AND is_active = true
        AND (${input.search} = '' OR name ILIKE ${`%${input.search}%`} OR barcode ILIKE ${`%${input.search}%`} OR coalesce(plu, '') ILIKE ${`%${input.search}%`})
        AND (${input.lowStock} = false OR quantity <= greatest(min_quantity, reorder_point))
        AND (${input.expiring} = false OR (expiry_date IS NOT NULL AND expiry_date <= current_date + expiry_alert_days))
      ORDER BY name, barcode
      LIMIT ${input.limit}
    `)),

  createGroceryItem: admittedTenantProcedure
    .input(z.object({
      barcode: z.string().min(1).max(50), plu: z.string().max(20).optional(), name: z.string().min(2).max(255), nameEn: z.string().max(255).optional(),
      category: z.string().max(100).optional(), unit: z.enum(["piece", "kg", "liter", "box", "pack"]).default("piece"), weight: z.number().nonnegative().optional(),
      costPrice: z.number().nonnegative().default(0), sellPrice: z.number().nonnegative().default(0), vatRate: z.number().min(0).max(100).default(15),
      minQuantity: z.number().int().nonnegative().default(0), reorderPoint: z.number().int().nonnegative().default(0), batchNumber: z.string().max(100).optional(),
      expiryDate: z.string().date().optional(), expiryAlertDays: z.number().int().nonnegative().max(3650).default(30), warehouseId: z.number().int().positive().optional(),
      branchId: z.number().int().positive().optional(), supplierId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const created = await rows<{ id: number }>(sql`
        INSERT INTO grocery_items (
          tenant_id, barcode, plu, name, name_en, category, unit, weight, cost_price, sell_price, vat_rate,
          min_quantity, reorder_point, batch_number, expiry_date, expiry_alert_days, warehouse_id, branch_id, supplier_id
        ) VALUES (
          ${ctx.tenantId}, ${input.barcode}, ${input.plu ?? null}, ${input.name}, ${input.nameEn ?? null}, ${input.category ?? null},
          ${input.unit}, ${input.weight ?? null}, ${input.costPrice}, ${input.sellPrice}, ${input.vatRate}, ${input.minQuantity}, ${input.reorderPoint},
          ${input.batchNumber ?? null}, ${input.expiryDate ?? null}::date, ${input.expiryAlertDays}, ${input.warehouseId ?? null}, ${input.branchId ?? null}, ${input.supplierId ?? null}
        ) RETURNING id
      `);
      return created[0];
    }),

  moveStock: admittedTenantProcedure
    .input(z.object({
      sector, itemId: z.number().int().positive(), type: movementType, quantity: z.number().int().positive(),
      unitCost: z.number().nonnegative().optional(), unitPrice: z.number().nonnegative().optional(), reference: z.string().max(50).optional(), notes: z.string().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
      const names = identifierFor(input.sector);
      const delta = deltaFor(input.type, input.quantity);
      return db.transaction(async tx => {
        const quantityColumn = input.sector === "inventory" ? "quantity" : "quantity";
        const current = await tx.execute(sql.raw(
          `SELECT ${quantityColumn}::numeric AS quantity FROM ${names.table} WHERE id = ${input.itemId} AND tenant_id = '${ctx.tenantId.replace(/'/g, "''")}' FOR UPDATE`
        ));
        if (current.rows.length !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "ITEM_NOT_FOUND" });
        const before = Number(current.rows[0].quantity ?? 0);
        const after = before + delta;
        if (after < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "INSUFFICIENT_STOCK" });
        await tx.execute(sql.raw(
          `UPDATE ${names.table} SET quantity = ${after}, updated_at = ${(Date.now())} WHERE id = ${input.itemId} AND tenant_id = '${ctx.tenantId.replace(/'/g, "''")}'`
        ));
        if (input.sector === "inventory") {
          await tx.execute(sql`
            INSERT INTO inventory_movements (tenant_id, item_id, movement_type, quantity, quantity_before, quantity_after, unit_cost, unit_price, reference, notes, created_by, source_sector)
            VALUES (${ctx.tenantId}, ${input.itemId}, ${input.type}, ${input.quantity}, ${before}, ${after}, ${input.unitCost ?? null}, ${input.unitPrice ?? null}, ${input.reference ?? null}, ${input.notes ?? null}, ${ctx.user.openId}, 'inventory')
          `);
        } else if (input.sector === "spare_parts") {
          await tx.execute(sql`
            INSERT INTO spare_part_movements (tenant_id, part_id, movement_type, quantity, quantity_before, quantity_after, unit_cost, unit_price, reference_number, notes)
            VALUES (${ctx.tenantId}, ${input.itemId}, ${input.type}, ${input.quantity}, ${before}, ${after}, ${input.unitCost ?? null}, ${input.unitPrice ?? null}, ${input.reference ?? null}, ${input.notes ?? null})
          `);
        } else {
          await tx.execute(sql`
            INSERT INTO grocery_movements (tenant_id, item_id, movement_type, quantity, quantity_before, quantity_after, unit_cost, unit_price, reference_number, notes)
            VALUES (${ctx.tenantId}, ${input.itemId}, ${input.type}, ${input.quantity}, ${before}, ${after}, ${input.unitCost ?? null}, ${input.unitPrice ?? null}, ${input.reference ?? null}, ${input.notes ?? null})
          `);
        }
        return { sector: input.sector, itemId: input.itemId, quantityBefore: before, quantityAfter: after };
      });
    }),

  logisticsSummary: admittedTenantProcedure.query(async ({ ctx }) => {
    const [summary] = await rows(sql`
      SELECT
        (SELECT count(*)::int FROM shipments WHERE tenant_id=${ctx.tenantId}) AS shipments,
        (SELECT count(*)::int FROM shipments WHERE tenant_id=${ctx.tenantId} AND status='in_transit') AS in_transit,
        (SELECT count(*)::int FROM trips WHERE tenant_id=${ctx.tenantId} AND status='active') AS active_trips,
        (SELECT count(*)::int FROM vehicles WHERE tenant_id=${ctx.tenantId} AND status='active') AS active_vehicles,
        (SELECT count(*)::int FROM invoices WHERE tenant_id=${ctx.tenantId} AND status='overdue') AS overdue_invoices
    `);
    return summary;
  }),
});
