/**
 * HRB Logistics ↔ Accounting Bridge
 * Each stock dispatch and its accounting draft are committed atomically.
 */
import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { journalEntries, journalLines, sparePartMovements, spareParts } from "../../drizzle/schema";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const ACCOUNT_CODES = {
  SPARE_PARTS_INVENTORY: "1300",
  COST_OF_MAINTENANCE: "5200",
  COST_OF_GOODS: "5100",
  LOGISTICS_EXPENSE: "5300",
};

const logisticsAccountingProcedure = admittedEnterpriseProcedure(
  "inventory",
  "inventory",
);

const transactionInput = z.object({
  partId: z.number().int().positive(),
  quantity: z.number().int().positive().max(1_000_000),
  reason: z.enum(["MAINTENANCE", "DISPATCH", "SALE", "DAMAGE"]),
  idempotencyKey: z.string().uuid(),
  referenceId: z.string().trim().max(128).optional(),
  department: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

type PartRow = {
  id: number;
  name: string;
  quantity: number;
  cost_price: string;
};

type ExistingReceiptRow = {
  part_id: number;
  quantity: number;
  unit_cost: string | null;
  journal_entry_id: number;
  reference: string;
  total_debit: string;
  description: string;
  status: string;
  notes: string | null;
};

type ReceiptMetadata = {
  inputHash: string;
  reason: string;
  referenceId: string | null;
  department: string | null;
  notes: string | null;
  remainingQuantity: number;
};

function inputHash(input: z.infer<typeof transactionInput>) {
  return createHash("sha256").update(JSON.stringify({
    partId: input.partId,
    quantity: input.quantity,
    reason: input.reason,
    referenceId: input.referenceId ?? null,
    department: input.department ?? null,
    notes: input.notes ?? null,
  })).digest("hex");
}

function parseReceiptMetadata(value: string | null): ReceiptMetadata | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ReceiptMetadata>;
    return typeof parsed.inputHash === "string"
      && typeof parsed.remainingQuantity === "number"
      ? parsed as ReceiptMetadata
      : null;
  } catch {
    return null;
  }
}

function movementType(reason: z.infer<typeof transactionInput>["reason"]) {
  if (reason === "SALE") return "sale";
  if (reason === "DAMAGE") return "damage";
  if (reason === "DISPATCH") return "transfer";
  return "adjustment";
}

function debitAccount(reason: z.infer<typeof transactionInput>["reason"]) {
  if (reason === "MAINTENANCE") return ACCOUNT_CODES.COST_OF_MAINTENANCE;
  if (reason === "SALE") return ACCOUNT_CODES.COST_OF_GOODS;
  return ACCOUNT_CODES.LOGISTICS_EXPENSE;
}

function debitAccountName(reason: z.infer<typeof transactionInput>["reason"]) {
  if (reason === "MAINTENANCE") return "تكلفة الصيانة";
  if (reason === "SALE") return "تكلفة البضاعة المباعة";
  return "مصاريف لوجستية";
}

export const logisticsAccountingRouter = router({
  processPartsTransaction: logisticsAccountingProcedure
    .input(transactionInput)
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة",
        });
      }

      const receiptReference = `LOG-${input.idempotencyKey}`;
      const requestHash = inputHash(input);

      return db.transaction(async (tx: any) => {
        await tx.execute(sql`
          SELECT pg_advisory_xact_lock(
            hashtext(${ctx.tenantId}),
            hashtext(${input.idempotencyKey})
          )
        `);

        const prior = await tx.execute(sql`
          SELECT
            m.part_id,
            m.quantity,
            m.unit_cost,
            m.journal_entry_id,
            m.notes,
            j.reference,
            j.total_debit,
            j.description,
            j.status
          FROM spare_part_movements m
          JOIN journal_entries j
            ON j.tenant_id=m.tenant_id AND j.id=m.journal_entry_id
          WHERE m.tenant_id=${ctx.tenantId}
            AND m.reference_number=${receiptReference}
          LIMIT 1
        `);
        const existing = prior.rows[0] as ExistingReceiptRow | undefined;
        if (existing) {
          const metadata = parseReceiptMetadata(existing.notes);
          if (!metadata || metadata.inputHash !== requestHash) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "تم استخدام مفتاح منع التكرار لطلب مختلف",
            });
          }
          return {
            success: true,
            deduplicated: true,
            inventoryUpdate: {
              partId: existing.part_id,
              deductedQuantity: existing.quantity,
              remainingQuantity: metadata.remainingQuantity,
              status: "DISPATCHED" as const,
            },
            journalEntry: {
              id: existing.journal_entry_id,
              reference: existing.reference,
              debitAccount: debitAccount(input.reason),
              creditAccount: ACCOUNT_CODES.SPARE_PARTS_INVENTORY,
              amount: Number(existing.total_debit),
              status: existing.status.toUpperCase(),
              description: existing.description,
            },
          };
        }

        const locked = await tx.execute(sql`
          SELECT id,name,quantity,cost_price
          FROM spare_parts
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.partId}
            AND is_active=true
          LIMIT 1
          FOR UPDATE
        `);
        const part = locked.rows[0] as PartRow | undefined;
        if (!part) {
          throw new TRPCError({ code: "NOT_FOUND", message: "القطعة غير موجودة" });
        }
        if (Number(part.quantity) < input.quantity) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `الرصيد غير كافٍ. المتاح: ${part.quantity}`,
          });
        }

        const unitCost = Number(part.cost_price ?? 0);
        const totalAmount = input.quantity * unitCost;
        const quantityBefore = Number(part.quantity);
        const updated = await tx.execute(sql`
          UPDATE spare_parts
          SET quantity=quantity-${input.quantity}, updated_at=${Date.now()}
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.partId}
            AND quantity >= ${input.quantity}
          RETURNING quantity
        `);
        const remainingQuantity = Number(updated.rows[0]?.quantity);
        if (updated.rows.length !== 1 || remainingQuantity !== quantityBefore - input.quantity) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "تغير الرصيد أثناء تنفيذ العملية؛ أعد المحاولة",
          });
        }

        const accountCode = debitAccount(input.reason);
        const description = `صرف ${input.quantity} × ${part.name} — ${input.reason}`;
        const entryNumber = `LOG-${input.idempotencyKey.replaceAll("-", "").slice(0, 26)}`;

        const [entry] = await tx.insert(journalEntries).values({
          tenantId: ctx.tenantId,
          entryNumber,
          date: new Date().toISOString().split("T")[0],
          reference: receiptReference,
          description,
          status: "draft",
          totalDebit: String(totalAmount),
          totalCredit: String(totalAmount),
          type: "inventory",
          createdBy: ctx.user.name ?? "system",
        }).returning();

        await tx.insert(journalLines).values([
          {
            entryId: entry.id,
            accountId: 0,
            accountCode,
            accountName: debitAccountName(input.reason),
            debit: String(totalAmount),
            credit: "0",
            description: `مصروف: ${part.name}`,
          },
          {
            entryId: entry.id,
            accountId: 0,
            accountCode: ACCOUNT_CODES.SPARE_PARTS_INVENTORY,
            accountName: "مخزون قطع الغيار",
            debit: "0",
            credit: String(totalAmount),
            description: `خصم مخزون: ${part.name}`,
          },
        ]);

        const receiptMetadata: ReceiptMetadata = {
          inputHash: requestHash,
          reason: input.reason,
          referenceId: input.referenceId ?? null,
          department: input.department ?? null,
          notes: input.notes ?? null,
          remainingQuantity,
        };
        await tx.insert(sparePartMovements).values({
          tenantId: ctx.tenantId,
          partId: input.partId,
          movementType: movementType(input.reason),
          quantity: input.quantity,
          quantityBefore,
          quantityAfter: remainingQuantity,
          unitCost: String(unitCost),
          referenceNumber: receiptReference,
          journalEntryId: entry.id,
          notes: JSON.stringify(receiptMetadata),
          createdBy: ctx.user.id,
        });

        return {
          success: true,
          deduplicated: false,
          inventoryUpdate: {
            partId: input.partId,
            deductedQuantity: input.quantity,
            remainingQuantity,
            status: "DISPATCHED" as const,
          },
          journalEntry: {
            id: entry.id,
            reference: receiptReference,
            debitAccount: accountCode,
            creditAccount: ACCOUNT_CODES.SPARE_PARTS_INVENTORY,
            amount: totalAmount,
            status: "DRAFT" as const,
            description,
          },
        };
      });
    }),

  getLinkedTransactions: logisticsAccountingProcedure
    .input(z.object({
      limit: z.number().int().min(1).max(100).default(20),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
      const movements = await db.select().from(sparePartMovements)
        .where(eq(sparePartMovements.tenantId, ctx.tenantId))
        .orderBy(sql`${sparePartMovements.createdAt} DESC`)
        .limit(input.limit)
        .offset(input.offset);
      return { movements, total: movements.length };
    }),

  getInventoryValue: logisticsAccountingProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
    const result = await db.select({
      totalValue: sql<string>`COALESCE(SUM(${spareParts.quantity} * ${spareParts.costPrice}), 0)`,
      totalItems: sql<number>`COALESCE(SUM(${spareParts.quantity}), 0)`,
      uniqueParts: sql<number>`COUNT(*)`,
    }).from(spareParts).where(eq(spareParts.tenantId, ctx.tenantId));
    return result[0] ?? { totalValue: "0", totalItems: 0, uniqueParts: 0 };
  }),
});
