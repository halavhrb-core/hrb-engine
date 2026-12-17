import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  ASSET_STATUSES,
  AssetCsvError,
  assetUpdateDecision,
  canWriteAssets,
  canonicalizeAssetInput,
  parseAssetCsv,
  planAssetImport,
  type AssetCsvRow,
  type AssetStatus,
} from "../../shared/operationalAssets";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const readAssets = admittedEnterpriseProcedure("locations", "locations");

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

function requireWriter(role: string) {
  if (!canWriteAssets(role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "تعديل الأصول يتطلب مدير المؤسسة" });
  }
}

const assetInput = z.object({
  assetNumber: z.string().trim().min(1).max(64),
  assetType: z.string().trim().min(1).max(64),
  plate: z.string().trim().max(40).nullable().optional(),
  status: z.enum(ASSET_STATUSES).default("ACTIVE"),
  location: z.string().trim().min(1).max(180),
});

async function existingKeys(db: Awaited<ReturnType<typeof requireDb>>, tenantId: string) {
  const result = await db.execute(sql`
    SELECT asset_number, plate
    FROM assets
    WHERE tenant_id = ${tenantId}
  `);
  const numbers = new Set<string>();
  const plates = new Set<string>();
  for (const row of result.rows as { asset_number: string; plate: string | null }[]) {
    numbers.add(row.asset_number);
    if (row.plate) plates.add(row.plate);
  }
  return { numbers, plates };
}

async function insertAsset(
  db: Awaited<ReturnType<typeof requireDb>>,
  tenantId: string,
  userId: number,
  row: AssetCsvRow,
) {
  const id = randomUUID();
  const movementId = randomUUID();
  await db.execute(sql`
    INSERT INTO assets
      (id, tenant_id, asset_number, asset_type, plate, status, location, created_by)
    VALUES
      (${id}::uuid, ${tenantId}, ${row.assetNumber}, ${row.assetType}, ${row.plate},
       ${row.status}, ${row.location}, ${userId})
  `);
  await db.execute(sql`
    INSERT INTO asset_movements
      (id, tenant_id, asset_id, from_location, to_location, from_status, to_status, note, recorded_by)
    VALUES
      (${movementId}::uuid, ${tenantId}, ${id}::uuid, NULL, ${row.location}, NULL, ${row.status},
       'تسجيل الأصل', ${userId})
  `);
  return id;
}

export const operationalAssetsRouter = router({
  list: readAssets.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT id, asset_number AS "assetNumber", asset_type AS "assetType", plate,
             status, location, updated_at AS "updatedAt"
      FROM assets
      WHERE tenant_id = ${ctx.tenantId}
      ORDER BY asset_number
    `);
    return result.rows;
  }),

  create: readAssets.input(assetInput).mutation(async ({ ctx, input }) => {
    requireWriter(ctx.user.role);
    const db = await requireDb();
    const row = canonicalizeAssetInput(input);
    const plan = planAssetImport(await existingKeys(db, ctx.tenantId), [row]);
    if (plan.rejected.length) {
      throw new TRPCError({ code: "CONFLICT", message: "رقم الأصل أو اللوحة موجود مسبقاً داخل المؤسسة" });
    }
    return { id: await insertAsset(db, ctx.tenantId, ctx.user.id, plan.accepted[0]) };
  }),

  update: readAssets.input(z.object({
    id: z.string().uuid(),
    assetType: z.string().trim().min(1).max(64).optional(),
    plate: z.string().trim().max(40).nullable().optional(),
    status: z.enum(ASSET_STATUSES).optional(),
    location: z.string().trim().min(1).max(180).optional(),
  })).mutation(async ({ ctx, input }) => {
    requireWriter(ctx.user.role);
    const db = await requireDb();
    const current = await db.execute(sql`
      SELECT asset_type, plate, status, location
      FROM assets
      WHERE tenant_id = ${ctx.tenantId} AND id = ${input.id}::uuid
      LIMIT 1
    `);
    const row = current.rows[0] as { asset_type: string; plate: string | null; status: AssetStatus; location: string } | undefined;
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "الأصل غير موجود" });
    const decision = assetUpdateDecision(
      { assetType: row.asset_type, plate: row.plate, status: row.status, location: row.location },
      {
        assetType: input.assetType ?? row.asset_type,
        plate: input.plate === undefined ? row.plate : input.plate,
        status: input.status ?? row.status,
        location: input.location ?? row.location,
      },
    );
    if (!decision.changed) return { id: input.id, unchanged: true };
    const next = decision.next;
    if (next.plate && next.plate !== row.plate) {
      const clash = await db.execute(sql`
        SELECT 1 FROM assets
        WHERE tenant_id = ${ctx.tenantId} AND plate = ${next.plate} AND id <> ${input.id}::uuid
        LIMIT 1
      `);
      if (clash.rows.length) throw new TRPCError({ code: "CONFLICT", message: "اللوحة مستخدمة لأصل آخر داخل المؤسسة" });
    }
    await db.execute(sql`
      UPDATE assets
      SET asset_type = ${next.assetType}, plate = ${next.plate}, status = ${next.status},
          location = ${next.location}, updated_at = now()
      WHERE tenant_id = ${ctx.tenantId} AND id = ${input.id}::uuid
    `);
    if (decision.recordMovement) {
      await db.execute(sql`
        INSERT INTO asset_movements
          (id, tenant_id, asset_id, from_location, to_location, from_status, to_status, note, recorded_by)
        VALUES
          (${randomUUID()}::uuid, ${ctx.tenantId}, ${input.id}::uuid, ${row.location}, ${next.location},
           ${row.status}, ${next.status}, 'تحديث الأصل', ${ctx.user.id})
      `);
    }
    return { id: input.id };
  }),

  importCsv: readAssets.input(z.object({ csv: z.string().min(1).max(500_000) })).mutation(async ({ ctx, input }) => {
    requireWriter(ctx.user.role);
    let rows: AssetCsvRow[];
    try {
      rows = parseAssetCsv(input.csv);
    } catch (error) {
      if (error instanceof AssetCsvError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
    const db = await requireDb();
    const plan = planAssetImport(await existingKeys(db, ctx.tenantId), rows);
    const ids: string[] = [];
    for (const row of plan.accepted) ids.push(await insertAsset(db, ctx.tenantId, ctx.user.id, row));
    return { imported: ids.length, rejected: plan.rejected };
  }),

  movements: readAssets.input(z.object({ assetId: z.string().uuid() })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const owned = await db.execute(sql`
      SELECT 1 FROM assets WHERE tenant_id = ${ctx.tenantId} AND id = ${input.assetId}::uuid LIMIT 1
    `);
    if (!owned.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "الأصل غير موجود" });
    const result = await db.execute(sql`
      SELECT id, from_location AS "fromLocation", to_location AS "toLocation",
             from_status AS "fromStatus", to_status AS "toStatus", note, recorded_at AS "recordedAt"
      FROM asset_movements
      WHERE tenant_id = ${ctx.tenantId} AND asset_id = ${input.assetId}::uuid
      ORDER BY recorded_at, id
    `);
    return result.rows;
  }),
});
