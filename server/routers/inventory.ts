import { z } from "zod";
import { sql } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function q<T = Record<string, unknown>>(query: string, params: (string | number | null)[] = []): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [T[], unknown];
  return result[0] ?? [];
}

async function qInsert(query: string, params: (string | number | null)[] = []): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [{ insertId: number }, unknown];
  return result[0]?.insertId ?? 0;
}

export const inventoryRouter = router({
  listWarehouses: protectedProcedure.query(async () => {
    return q("SELECT * FROM warehouses WHERE is_active=1 ORDER BY name");
  }),

  createWarehouse: protectedProcedure.input(z.object({
    name: z.string().min(2),
    code: z.string().min(1),
    address: z.string().optional(),
    capacity: z.number().optional(),
  })).mutation(async ({ input }) => {
    await qInsert(
      "INSERT INTO warehouses (tenant_id, name, code, address, capacity) VALUES (1,?,?,?,?)",
      [input.name, input.code, input.address || null, input.capacity || null]
    );
    return { success: true };
  }),

  listItems: protectedProcedure.input(z.object({
    warehouseId: z.number().optional(),
    search: z.string().optional(),
    lowStock: z.boolean().optional(),
  })).query(async ({ input }) => {
    let sql2 = `SELECT i.*, w.name as warehouse_name FROM inventory_items i LEFT JOIN warehouses w ON w.id=i.warehouse_id WHERE i.is_active=1`;
    const params: (string | number | null)[] = [];
    if (input.warehouseId) { sql2 += " AND i.warehouse_id=?"; params.push(input.warehouseId); }
    if (input.search) { sql2 += " AND i.name LIKE ?"; params.push(`%${input.search}%`); }
    if (input.lowStock) { sql2 += " AND i.current_qty <= i.reorder_level"; }
    sql2 += " ORDER BY i.name LIMIT 100";
    return q(sql2, params);
  }),

  createItem: protectedProcedure.input(z.object({
    warehouseId: z.number(),
    sku: z.string().min(1),
    name: z.string().min(2),
    category: z.string().optional(),
    unit: z.string().default("قطعة"),
    currentQty: z.number().default(0),
    reorderLevel: z.number().default(0),
    unitCost: z.number().default(0),
    barcode: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qInsert(
      "INSERT INTO inventory_items (tenant_id,warehouse_id,sku,name,category,unit,current_qty,reorder_level,unit_cost,barcode) VALUES (1,?,?,?,?,?,?,?,?,?)",
      [input.warehouseId, input.sku, input.name, input.category || null, input.unit, input.currentQty, input.reorderLevel, input.unitCost, input.barcode || null]
    );
    return { success: true };
  }),

  addMovement: protectedProcedure.input(z.object({
    itemId: z.number(),
    warehouseId: z.number(),
    type: z.enum(["in", "out", "transfer", "adjustment"]),
    qty: z.number().min(1),
    reference: z.string().optional(),
    notes: z.string().optional(),
  })).mutation(async ({ input }) => {
    const rows = await q<{ current_qty: number }>("SELECT current_qty FROM inventory_items WHERE id=?", [input.itemId]);
    const currentQty = Number(rows[0]?.current_qty ?? 0);
    const newQty = input.type === "out" ? currentQty - input.qty : currentQty + input.qty;
    if (newQty < 0) throw new Error("الكمية غير كافية في المخزون");
    const db = await getDb();
    if (db) await db.execute(sql.raw(`UPDATE inventory_items SET current_qty=${newQty} WHERE id=${input.itemId}`));
    await qInsert(
      "INSERT INTO inventory_movements (tenant_id,item_id,warehouse_id,type,qty,qty_before,qty_after,reference,notes) VALUES (1,?,?,?,?,?,?,?,?)",
      [input.itemId, input.warehouseId, input.type, input.qty, currentQty, newQty, input.reference || null, input.notes || null]
    );
    return { success: true, newQty };
  }),

  listMovements: protectedProcedure.input(z.object({
    itemId: z.number().optional(),
    warehouseId: z.number().optional(),
    limit: z.number().default(50),
  })).query(async ({ input }) => {
    let sql2 = `SELECT m.*, i.name as item_name, i.sku, w.name as warehouse_name FROM inventory_movements m LEFT JOIN inventory_items i ON i.id=m.item_id LEFT JOIN warehouses w ON w.id=m.warehouse_id WHERE 1=1`;
    const params: (string | number | null)[] = [];
    if (input.itemId) { sql2 += " AND m.item_id=?"; params.push(input.itemId); }
    if (input.warehouseId) { sql2 += " AND m.warehouse_id=?"; params.push(input.warehouseId); }
    sql2 += ` ORDER BY m.created_at DESC LIMIT ${input.limit}`;
    return q(sql2, params);
  }),

  getStats: protectedProcedure.query(async () => {
    const rows = await q<{ total_items: number; total_qty: number; total_value: number; low_stock_count: number; out_of_stock: number }>(
      `SELECT COUNT(*) as total_items, SUM(current_qty) as total_qty, SUM(current_qty*unit_cost) as total_value, SUM(CASE WHEN current_qty<=reorder_level THEN 1 ELSE 0 END) as low_stock_count, SUM(CASE WHEN current_qty=0 THEN 1 ELSE 0 END) as out_of_stock FROM inventory_items WHERE is_active=1`
    );
    return rows[0] ?? {};
  }),
});
