import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function query<T>(statement: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "DATABASE_UNAVAILABLE",
    });
  }
  const result = await db.execute(statement);
  return result.rows as T[];
}

const manufacturingProcedure = admittedEnterpriseProcedure(
  "manufacturing",
  "manufacturing",
);

const batchStatus = z.enum([
  "PLANNED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

type ProductRow = {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  unit: string;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
};

type BatchRow = {
  id: number;
  batchCode: string;
  productId: number;
  productSku: string;
  productName: string;
  plannedQuantity: string | null;
  producedQuantity: string | null;
  status: z.infer<typeof batchStatus>;
  startedAt: Date | string | null;
  completedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export const manufacturingRouter = router({
  readiness: manufacturingProcedure.query(async ({ ctx }) => {
    const [state] = await query<{
      products: boolean;
      productionBatches: boolean;
    }>(sql`
      SELECT
        to_regclass('public.manufacturing_products') IS NOT NULL AS products,
        to_regclass('public.production_batches') IS NOT NULL AS "productionBatches"
    `);
    return { tenantId: ctx.tenantId, ...state };
  }),

  summary: manufacturingProcedure.query(async ({ ctx }) => {
    const [summary] = await query<{
      productCount: number;
      batchCount: number;
      plannedCount: number;
      inProgressCount: number;
      completedCount: number;
      plannedQuantity: string;
      producedQuantity: string;
    }>(sql`
      SELECT
        (SELECT count(*)::int
           FROM manufacturing_products p
          WHERE p.tenant_id=${ctx.tenantId} AND p.is_active=true) AS "productCount",
        count(b.id)::int AS "batchCount",
        count(b.id) FILTER (WHERE b.status='PLANNED')::int AS "plannedCount",
        count(b.id) FILTER (WHERE b.status='IN_PROGRESS')::int AS "inProgressCount",
        count(b.id) FILTER (WHERE b.status='COMPLETED')::int AS "completedCount",
        coalesce(sum(b.planned_quantity),0)::text AS "plannedQuantity",
        coalesce(sum(b.produced_quantity),0)::text AS "producedQuantity"
      FROM production_batches b
      WHERE b.tenant_id=${ctx.tenantId}
    `);
    return summary;
  }),

  listProducts: manufacturingProcedure
    .input(z.object({
      search: z.string().trim().max(120).default(""),
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(({ ctx, input }) => query<ProductRow>(sql`
      SELECT
        id,
        sku,
        name,
        category,
        unit,
        is_active AS "isActive",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM manufacturing_products
      WHERE tenant_id=${ctx.tenantId}
        AND is_active=true
        AND (
          ${input.search}=''
          OR sku ILIKE ${"%" + input.search + "%"}
          OR name ILIKE ${"%" + input.search + "%"}
          OR coalesce(category,'') ILIKE ${"%" + input.search + "%"}
        )
      ORDER BY name, sku
      LIMIT ${input.limit}
    `)),

  createProduct: manufacturingProcedure
    .input(z.object({
      sku: z.string().trim().min(1).max(128),
      name: z.string().trim().min(2).max(256),
      category: z.string().trim().max(128).optional(),
      unit: z.string().trim().min(1).max(32).default("piece"),
    }))
    .mutation(async ({ ctx, input }) => {
      const created = await query<{ id: number }>(sql`
        INSERT INTO manufacturing_products
          (tenant_id, sku, name, category, unit)
        VALUES
          (${ctx.tenantId}, ${input.sku}, ${input.name},
           ${input.category || null}, ${input.unit})
        ON CONFLICT (tenant_id, sku) DO NOTHING
        RETURNING id
      `);
      if (!created[0]) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "رمز المنتج موجود مسبقًا داخل هذه المؤسسة",
        });
      }
      return created[0];
    }),

  listBatches: manufacturingProcedure
    .input(z.object({
      search: z.string().trim().max(120).default(""),
      status: batchStatus.optional(),
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(({ ctx, input }) => query<BatchRow>(sql`
      SELECT
        b.id,
        b.batch_code AS "batchCode",
        b.product_id AS "productId",
        p.sku AS "productSku",
        p.name AS "productName",
        b.planned_quantity::text AS "plannedQuantity",
        b.produced_quantity::text AS "producedQuantity",
        b.status,
        b.started_at AS "startedAt",
        b.completed_at AS "completedAt",
        b.created_at AS "createdAt",
        b.updated_at AS "updatedAt"
      FROM production_batches b
      JOIN manufacturing_products p
        ON p.id=b.product_id
       AND p.tenant_id=b.tenant_id
      WHERE b.tenant_id=${ctx.tenantId}
        AND (${input.status ?? ""}='' OR b.status=${input.status ?? ""})
        AND (
          ${input.search}=''
          OR b.batch_code ILIKE ${"%" + input.search + "%"}
          OR p.sku ILIKE ${"%" + input.search + "%"}
          OR p.name ILIKE ${"%" + input.search + "%"}
        )
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT ${input.limit}
    `)),

  createBatch: manufacturingProcedure
    .input(z.object({
      batchCode: z.string().trim().min(1).max(128),
      productId: z.number().int().positive(),
      plannedQuantity: z.number().nonnegative().default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const created = await query<{ id: number }>(sql`
        INSERT INTO production_batches
          (tenant_id, batch_code, product_id, planned_quantity, produced_quantity, status)
        SELECT
          ${ctx.tenantId},
          ${input.batchCode},
          p.id,
          ${input.plannedQuantity},
          0,
          'PLANNED'
        FROM manufacturing_products p
        WHERE p.id=${input.productId}
          AND p.tenant_id=${ctx.tenantId}
          AND p.is_active=true
        ON CONFLICT (tenant_id, batch_code) DO NOTHING
        RETURNING id
      `);
      if (!created[0]) {
        const product = await query<{ id: number }>(sql`
          SELECT id
          FROM manufacturing_products
          WHERE id=${input.productId}
            AND tenant_id=${ctx.tenantId}
            AND is_active=true
          LIMIT 1
        `);
        if (!product[0]) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "المنتج غير موجود داخل المؤسسة الحالية",
          });
        }
        throw new TRPCError({
          code: "CONFLICT",
          message: "رقم دفعة الإنتاج موجود مسبقًا داخل هذه المؤسسة",
        });
      }
      return created[0];
    }),

  updateBatch: manufacturingProcedure
    .input(z.object({
      id: z.number().int().positive(),
      status: batchStatus,
      producedQuantity: z.number().nonnegative().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const updated = await query<{ id: number }>(sql`
        UPDATE production_batches
        SET
          status=${input.status},
          produced_quantity=coalesce(${input.producedQuantity ?? null}, produced_quantity),
          started_at=CASE
            WHEN ${input.status}='IN_PROGRESS' THEN coalesce(started_at, now())
            ELSE started_at
          END,
          completed_at=CASE
            WHEN ${input.status}='COMPLETED' THEN coalesce(completed_at, now())
            WHEN ${input.status} IN ('PLANNED','IN_PROGRESS') THEN NULL
            ELSE completed_at
          END,
          updated_at=now()
        WHERE id=${input.id}
          AND tenant_id=${ctx.tenantId}
        RETURNING id
      `);
      if (!updated[0]) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "دفعة الإنتاج غير موجودة داخل المؤسسة الحالية",
        });
      }
      return updated[0];
    }),
});
