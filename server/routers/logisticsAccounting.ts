/**
 * HRB Logistics ↔ Accounting Bridge
 * كل حركة مخزون تُنشئ قيد محاسبي تلقائي
 */
import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { spareParts, sparePartMovements, journalEntries, journalLines } from "../../drizzle/schema";
import { eq, and, sql } from "drizzle-orm";

const ACCOUNT_CODES = {
  SPARE_PARTS_INVENTORY: "1300",
  COST_OF_MAINTENANCE: "5200",
  COST_OF_GOODS: "5100",
  LOGISTICS_EXPENSE: "5300",
};

export const logisticsAccountingRouter = router({
  processPartsTransaction: protectedProcedure
    .input(z.object({
      partId: z.number(),
      quantity: z.number().min(1),
      reason: z.enum(["MAINTENANCE", "DISPATCH", "SALE", "DAMAGE"]),
      referenceId: z.string().optional(),
      department: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "قاعدة البيانات غير متاحة" });
      const tenantId = (ctx as any).tenantId ?? "burg-logistics";

      const [part] = await db.select().from(spareParts)
        .where(and(eq(spareParts.tenantId, tenantId), eq(spareParts.id, input.partId)));
      if (!part) throw new TRPCError({ code: "NOT_FOUND", message: "القطعة غير موجودة" });
      if (part.quantity < input.quantity) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "الرصيد غير كافٍ. المتاح: " + part.quantity });
      }

      const unitCost = Number(part.costPrice ?? 0);
      const totalAmount = input.quantity * unitCost;

      await db.update(spareParts)
        .set({ quantity: sql`${spareParts.quantity} - ${input.quantity}` })
        .where(eq(spareParts.id, input.partId));

      await db.insert(sparePartMovements).values({
        tenantId,
        partId: input.partId,
        movementType: "sale",
        quantity: input.quantity,
        unitCost: String(unitCost),
        referenceNumber: input.referenceId ?? null,
        notes: input.reason + ": " + (input.notes ?? ""),
      });

      const debitAccountCode = input.reason === "MAINTENANCE"
        ? ACCOUNT_CODES.COST_OF_MAINTENANCE
        : input.reason === "SALE"
          ? ACCOUNT_CODES.COST_OF_GOODS
          : ACCOUNT_CODES.LOGISTICS_EXPENSE;

      const reference = "AUTO-LOGISTICS-" + input.partId + "-" + Date.now();
      const description = "صرف " + input.quantity + " × " + part.name + " — " + input.reason;

      const [entry] = await db.insert(journalEntries).values({
        tenantId,
        entryNumber: reference,
        date: new Date().toISOString().split("T")[0],
        reference,
        description,
        status: "posted",
        totalDebit: String(totalAmount),
        totalCredit: String(totalAmount),
        type: "inventory",
        createdBy: ctx.user?.name ?? "system",
      }).returning();

      await db.insert(journalLines).values([
        {
          entryId: entry.id,
          accountId: 0,
          accountCode: debitAccountCode,
          accountName: input.reason === "MAINTENANCE" ? "تكلفة الصيانة" : input.reason === "SALE" ? "تكلفة البضاعة المباعة" : "مصاريف لوجستية",
          debit: String(totalAmount),
          credit: "0",
          description: "مصروف: " + part.name,
        },
        {
          entryId: entry.id,
          accountId: 0,
          accountCode: ACCOUNT_CODES.SPARE_PARTS_INVENTORY,
          accountName: "مخزون قطع الغيار",
          debit: "0",
          credit: String(totalAmount),
          description: "خصم مخزون: " + part.name,
        },
      ]);

      return {
        success: true,
        inventoryUpdate: { partId: input.partId, deductedQuantity: input.quantity, remainingQuantity: part.quantity - input.quantity, status: "DISPATCHED" },
        journalEntry: { id: entry.id, reference, debitAccount: debitAccountCode, creditAccount: ACCOUNT_CODES.SPARE_PARTS_INVENTORY, amount: totalAmount, status: "POSTED", description },
      };
    }),

  getLinkedTransactions: protectedProcedure
    .input(z.object({ limit: z.number().min(1).max(100).default(20), offset: z.number().min(0).default(0) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "قاعدة البيانات غير متاحة" });
      const tenantId = (ctx as any).tenantId ?? "burg-logistics";
      const movements = await db.select().from(sparePartMovements)
        .where(eq(sparePartMovements.tenantId, tenantId))
        .orderBy(sql`${sparePartMovements.createdAt} DESC`)
        .limit(input.limit).offset(input.offset);
      return { movements, total: movements.length };
    }),

  getInventoryValue: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "قاعدة البيانات غير متاحة" });
    const tenantId = (ctx as any).tenantId ?? "burg-logistics";
    const result = await db.select({
      totalValue: sql<string>`COALESCE(SUM(${spareParts.quantity} * ${spareParts.costPrice}), 0)`,
      totalItems: sql<number>`COALESCE(SUM(${spareParts.quantity}), 0)`,
      uniqueParts: sql<number>`COUNT(*)`,
    }).from(spareParts).where(eq(spareParts.tenantId, tenantId));
    return result[0] ?? { totalValue: "0", totalItems: 0, uniqueParts: 0 };
  }),
});
