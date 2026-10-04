import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  }
  return db;
}

const purchasingProcedure = admittedEnterpriseProcedure("purchasing", "warehouse");

function requireManager(user: { role: string }) {
  if (user.role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "إدارة الموردين وأوامر الشراء تتطلب مدير المؤسسة",
    });
  }
}

const orderLine = z.object({
  itemId: z.number().int().positive(),
  quantity: z.number().positive().max(1_000_000),
  unitCost: z.number().nonnegative().max(1_000_000),
  vatRate: z.number().min(0).max(100).default(15),
});

export const purchasingRouter = router({
  readiness: purchasingProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        to_regclass('public.suppliers') IS NOT NULL AS suppliers,
        to_regclass('public.purchase_orders') IS NOT NULL AS orders,
        to_regclass('public.purchase_order_lines') IS NOT NULL AS lines,
        to_regclass('public.inventory_items') IS NOT NULL AS inventory,
        to_regclass('public.warehouses') IS NOT NULL AS warehouses
    `);
    const state = result.rows[0] as {
      suppliers?: boolean;
      orders?: boolean;
      lines?: boolean;
      inventory?: boolean;
      warehouses?: boolean;
    } | undefined;
    return {
      tenantId: ctx.tenantId,
      suppliers: state?.suppliers === true,
      orders: state?.orders === true,
      lines: state?.lines === true,
      inventory: state?.inventory === true,
      warehouses: state?.warehouses === true,
    };
  }),

  listSuppliers: purchasingProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT id,name,phone,email,address,tax_number AS "taxNumber",
             commercial_reg AS "commercialReg",payment_terms AS "paymentTerms"
      FROM suppliers
      WHERE tenant_id=${ctx.tenantId} AND is_active=true
      ORDER BY name,id
    `);
    return result.rows;
  }),

  createSupplier: purchasingProcedure
    .input(z.object({
      name: z.string().trim().min(2).max(255),
      phone: z.string().trim().max(20).optional(),
      email: z.string().trim().email().max(255).optional(),
      taxNumber: z.string().trim().max(30).optional(),
      commercialReg: z.string().trim().max(30).optional(),
      paymentTerms: z.string().trim().max(50).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const existing = await db.execute(sql`
        SELECT id FROM suppliers
        WHERE tenant_id=${ctx.tenantId}
          AND is_active=true
          AND lower(name)=lower(${input.name})
        LIMIT 1
      `);
      if (existing.rows.length) {
        throw new TRPCError({ code: "CONFLICT", message: "المورد موجود مسبقاً" });
      }
      const created = await db.execute(sql`
        INSERT INTO suppliers
          (tenant_id,name,phone,email,tax_number,commercial_reg,payment_terms)
        VALUES
          (${ctx.tenantId},${input.name},${input.phone ?? null},${input.email ?? null},
           ${input.taxNumber ?? null},${input.commercialReg ?? null},${input.paymentTerms ?? null})
        RETURNING id,name
      `);
      return created.rows[0];
    }),

  listOrders: purchasingProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(100) }).default({ limit: 100 }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT
          p.id,p.order_number AS "orderNumber",p.status,p.subtotal::text AS subtotal,
          p.tax_total::text AS "taxTotal",p.grand_total::text AS "grandTotal",
          p.notes,p.created_at AS "createdAt",p.approved_at AS "approvedAt",
          p.received_at AS "receivedAt",s.name AS "supplierName",
          w.name AS "warehouseName",count(l.id)::int AS "lineCount"
        FROM purchase_orders p
        LEFT JOIN suppliers s ON s.id=p.supplier_id AND s.tenant_id=p.tenant_id
        LEFT JOIN warehouses w ON w.id=p.warehouse_id AND w.tenant_id=p.tenant_id
        LEFT JOIN purchase_order_lines l
          ON l.purchase_order_id=p.id AND l.tenant_id=p.tenant_id
        WHERE p.tenant_id=${ctx.tenantId} AND p.sector='inventory'
        GROUP BY p.id,s.name,w.name
        ORDER BY p.created_at DESC,p.id DESC
        LIMIT ${input.limit}
      `);
      return result.rows;
    }),

  createOrder: purchasingProcedure
    .input(z.object({
      supplierId: z.number().int().positive(),
      warehouseId: z.number().int().positive(),
      notes: z.string().trim().max(2000).optional(),
      lines: z.array(orderLine).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        const supplier = await tx.execute(sql`
          SELECT id FROM suppliers
          WHERE tenant_id=${ctx.tenantId} AND id=${input.supplierId} AND is_active=true
          FOR SHARE
        `);
        if (!supplier.rows.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "المورد غير موجود داخل المؤسسة" });
        }
        const warehouse = await tx.execute(sql`
          SELECT id,branch_id FROM warehouses
          WHERE tenant_id=${ctx.tenantId} AND id=${input.warehouseId} AND is_active=true
          FOR SHARE
        `);
        if (!warehouse.rows.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "المستودع غير موجود داخل المؤسسة" });
        }

        const uniqueItemIds = [...new Set(input.lines.map(line => line.itemId))];
        const itemRows = await tx.execute(sql`
          SELECT id,name,vat_rate
          FROM inventory_items
          WHERE tenant_id=${ctx.tenantId}
            AND is_active=true
            AND id IN (${sql.join(uniqueItemIds.map(id => sql`${id}`), sql`,`)})
          FOR SHARE
        `);
        const byId = new Map(
          (itemRows.rows as Array<{ id: number; name: string; vat_rate: string }>).map(row => [Number(row.id), row]),
        );
        if (byId.size !== uniqueItemIds.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "أحد أصناف أمر الشراء غير موجود داخل المؤسسة" });
        }

        const subtotal = input.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
        const taxTotal = input.lines.reduce(
          (sum, line) => sum + line.quantity * line.unitCost * (line.vatRate / 100),
          0,
        );
        const grandTotal = subtotal + taxTotal;
        const orderNumber = `PO-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;

        const created = await tx.execute(sql`
          INSERT INTO purchase_orders
            (tenant_id,order_number,sector,supplier_id,warehouse_id,status,
             subtotal,tax_total,grand_total,notes,created_by)
          VALUES
            (${ctx.tenantId},${orderNumber},'inventory',${input.supplierId},${input.warehouseId},
             'draft',${subtotal},${taxTotal},${grandTotal},${input.notes ?? null},${ctx.user.openId})
          RETURNING id
        `);
        const orderId = Number((created.rows[0] as { id: number }).id);

        for (const line of input.lines) {
          const item = byId.get(line.itemId)!;
          const lineTotal = line.quantity * line.unitCost * (1 + line.vatRate / 100);
          await tx.execute(sql`
            INSERT INTO purchase_order_lines
              (tenant_id,purchase_order_id,item_id,description,ordered_qty,received_qty,
               unit_cost,vat_rate,line_total)
            VALUES
              (${ctx.tenantId},${orderId},${line.itemId},${item.name},${line.quantity},0,
               ${line.unitCost},${line.vatRate},${lineTotal})
          `);
        }

        return { id: orderId, orderNumber, subtotal, taxTotal, grandTotal };
      });
    }),

  approveOrder: purchasingProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE purchase_orders
        SET status='approved',approved_at=now()
        WHERE tenant_id=${ctx.tenantId} AND id=${input.id}
          AND sector='inventory' AND status='draft'
        RETURNING id,order_number AS "orderNumber",status
      `);
      if (!result.rows.length) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "أمر الشراء غير موجود أو ليس في حالة مسودة" });
      }
      return result.rows[0];
    }),

  receiveOrder: purchasingProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        const orderResult = await tx.execute(sql`
          SELECT id,order_number,warehouse_id,status
          FROM purchase_orders
          WHERE tenant_id=${ctx.tenantId} AND id=${input.id}
            AND sector='inventory' AND status IN ('approved','partially_received')
          FOR UPDATE
        `);
        const order = orderResult.rows[0] as
          | { id: number; order_number: string; warehouse_id: number | null; status: string }
          | undefined;
        if (!order?.warehouse_id) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "أمر الشراء غير جاهز للاستلام" });
        }

        const warehouseResult = await tx.execute(sql`
          SELECT id,branch_id FROM warehouses
          WHERE tenant_id=${ctx.tenantId} AND id=${order.warehouse_id} AND is_active=true
          FOR SHARE
        `);
        const warehouse = warehouseResult.rows[0] as { id: number; branch_id: number | null } | undefined;
        if (!warehouse) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "مستودع أمر الشراء غير متاح" });
        }

        const linesResult = await tx.execute(sql`
          SELECT id,item_id,ordered_qty::text AS ordered_qty,received_qty::text AS received_qty,
                 unit_cost::text AS unit_cost
          FROM purchase_order_lines
          WHERE tenant_id=${ctx.tenantId} AND purchase_order_id=${order.id}
          FOR UPDATE
        `);
        for (const line of linesResult.rows as Array<{
          id: number; item_id: number; ordered_qty: string; received_qty: string; unit_cost: string;
        }>) {
          const remaining = Number(line.ordered_qty) - Number(line.received_qty);
          if (remaining <= 0) continue;

          const updated = await tx.execute(sql`
            UPDATE inventory_items
            SET quantity=quantity+${remaining},unit_cost=${Number(line.unit_cost)},updated_at=now()
            WHERE tenant_id=${ctx.tenantId} AND id=${line.item_id} AND is_active=true
            RETURNING (quantity-${remaining})::numeric AS before_qty,quantity::numeric AS after_qty
          `);
          if (!updated.rows.length) {
            throw new TRPCError({ code: "NOT_FOUND", message: "تعذر العثور على صنف من أمر الشراء" });
          }
          const stock = updated.rows[0] as { before_qty: string; after_qty: string };
          await tx.execute(sql`
            INSERT INTO inventory_movements
              (tenant_id,item_id,movement_type,quantity,quantity_before,quantity_after,
               unit_cost,reference,notes,created_by,source_sector,branch_id,user_id)
            VALUES
              (${ctx.tenantId},${line.item_id},'purchase',${remaining},
               ${Number(stock.before_qty)},${Number(stock.after_qty)},${Number(line.unit_cost)},
               ${order.order_number},'استلام أمر شراء مصنع',${ctx.user.openId},'inventory',
               ${warehouse.branch_id ?? null},${ctx.user.id})
          `);
          await tx.execute(sql`
            UPDATE purchase_order_lines
            SET received_qty=ordered_qty
            WHERE tenant_id=${ctx.tenantId} AND id=${line.id}
          `);
        }

        await tx.execute(sql`
          UPDATE purchase_orders
          SET status='received',received_at=now()
          WHERE tenant_id=${ctx.tenantId} AND id=${order.id}
        `);
        return { id: order.id, orderNumber: order.order_number, status: "received" as const };
      });
    }),

  cancelOrder: purchasingProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE purchase_orders
        SET status='cancelled'
        WHERE tenant_id=${ctx.tenantId} AND id=${input.id}
          AND sector='inventory' AND status IN ('draft','approved')
        RETURNING id,status
      `);
      if (!result.rows.length) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يمكن إلغاء أمر الشراء في حالته الحالية" });
      }
      return result.rows[0];
    }),
});
