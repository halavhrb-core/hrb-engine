import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { cropDateIssue, farmCode } from "../agricultureInput";

const codeSchema = z.string().transform((value) => farmCode(value) ?? "").pipe(
  z.string().min(1, "رمز الحقل أو الدورة مطلوب ولا يزيد على 128 حرفًا"),
);

const agricultureProcedure = admittedEnterpriseProcedure("agriculture", "agriculture");

async function rows(statement: ReturnType<typeof sql>) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const result = await db.execute(statement);
  return result.rows as Array<Record<string, unknown>>;
}

export const agricultureRouter = router({
  listFields: agricultureProcedure.query(async ({ ctx }) => rows(sql`
    SELECT f.id,f.field_code,f.name,f.region,f.area_hectares,f.irrigation_type,f.created_at,
           COUNT(c.id)::int AS cycle_count
    FROM farm_fields f
    LEFT JOIN crop_cycles c ON c.tenant_id=f.tenant_id AND c.field_id=f.id
    WHERE f.tenant_id=${ctx.tenantId} AND f.is_active=true
    GROUP BY f.id,f.field_code,f.name,f.region,f.area_hectares,f.irrigation_type,f.created_at
    ORDER BY f.name
  `)),

  createField: agricultureProcedure.input(z.object({
    code:codeSchema, name:z.string().trim().min(2).max(256),
    region:z.string().trim().max(128).optional(), areaHectares:z.number().nonnegative().optional(),
    irrigationType:z.enum(["PIVOT","DRIP","FLOOD","OTHER"]).optional(),
  })).mutation(async ({ ctx,input }) => {
    const created=await rows(sql`
      INSERT INTO farm_fields(tenant_id,field_code,name,region,area_hectares,irrigation_type)
      SELECT ${ctx.tenantId},${input.code},${input.name},${input.region ?? null},${input.areaHectares ?? null},${input.irrigationType ?? null}
      WHERE NOT EXISTS (
        SELECT 1 FROM farm_fields WHERE tenant_id=${ctx.tenantId} AND upper(btrim(field_code))=${input.code}
      )
      ON CONFLICT (tenant_id,field_code) DO NOTHING RETURNING id
    `);
    if(!created[0]) throw new TRPCError({code:"CONFLICT",message:"رمز الحقل مستخدم مسبقًا"});
    return {id:Number(created[0].id)};
  }),

  listCycles: agricultureProcedure.query(async ({ ctx }) => rows(sql`
    SELECT c.id,c.cycle_code,c.crop_type,c.cultivation_mode,c.planted_at,c.expected_harvest_at,c.status,
           f.id AS field_id,f.name AS field_name
    FROM crop_cycles c
    JOIN farm_fields f ON f.tenant_id=c.tenant_id AND f.id=c.field_id
    WHERE c.tenant_id=${ctx.tenantId}
    ORDER BY c.created_at DESC
    LIMIT 200
  `)),

  createCycle: agricultureProcedure.input(z.object({
    code:codeSchema, fieldId:z.number().int().positive(),
    cropType:z.string().trim().min(2).max(128), cultivationMode:z.enum(["CONTINUOUS","SEASONAL"]),
    plantedAt:z.string().date().optional(), expectedHarvestAt:z.string().date().optional(),
  }).refine((value) => !cropDateIssue(value), {
    path: ["expectedHarvestAt"],
    message: "تحقق من التاريخين. لا يمكن أن يسبق الحصاد تاريخ الزراعة",
  })).mutation(async ({ctx,input}) => {
    const created=await rows(sql`
      WITH active_field AS (
        SELECT id FROM farm_fields
        WHERE tenant_id=${ctx.tenantId} AND id=${input.fieldId} AND is_active=true
        FOR SHARE
      )
      INSERT INTO crop_cycles(tenant_id,cycle_code,field_id,crop_type,cultivation_mode,planted_at,expected_harvest_at)
      SELECT ${ctx.tenantId},${input.code},f.id,${input.cropType},${input.cultivationMode},${input.plantedAt ?? null}::date,${input.expectedHarvestAt ?? null}::date
      FROM active_field f
      WHERE NOT EXISTS (
        SELECT 1 FROM crop_cycles WHERE tenant_id=${ctx.tenantId} AND upper(btrim(cycle_code))=${input.code}
      )
      ON CONFLICT (tenant_id,cycle_code) DO NOTHING RETURNING id
    `);
    if(!created[0]) throw new TRPCError({code:"PRECONDITION_FAILED",message:"تحقق من الحقل ورمز الدورة"});
    return {id:Number(created[0].id)};
  }),
});
