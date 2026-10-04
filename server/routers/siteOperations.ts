import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { requireDb } from "./_helpers";
import { operationsSnapshot } from "../services/operationsSnapshot";

const sites = admittedEnterpriseProcedure("locations", "locations");
const devices = admittedEnterpriseProcedure("monitoring", "monitoring");
const profile = z
  .object({
    type: z
      .enum(["factory", "warehouse", "store", "office", "branch"])
      .default("factory"),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    areaM2: z.number().positive().max(100000000).optional(),
    floors: z.number().int().min(1).max(200).optional(),
    workingHours: z.string().trim().max(300).optional(),
  })
  .refine(
    v => (v.latitude == null) === (v.longitude == null),
    "أدخل الإحداثيين معاً"
  );
const siteInput = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().max(1000).optional(),
  profile: profile.default({ type: "factory" }),
});
const deviceInput = z
  .object({
    siteId: z.number().int().positive(),
    name: z.string().trim().min(2).max(160),
    deviceType: z.enum([
      "DVR",
      "NVR",
      "IP_CAMERA",
      "ANALOG_CAMERA",
      "SENSOR",
      "BARCODE_SCANNER",
      "COMPUTER",
      "PRINTER",
      "POS",
      "IOT",
      "GATE",
      "ACCESS_CONTROL",
    ]),
    manufacturer: z.string().trim().max(100).optional(),
    model: z.string().trim().max(100).optional(),
    channel: z.number().int().min(1).max(256).optional(),
    connectionMethod: z
      .enum([
        "UNCONFIGURED",
        "EDGE",
        "ONVIF",
        "RTSP",
        "ISAPI",
        "USB",
        "NETWORK",
      ])
      .default("UNCONFIGURED"),
  })
  .strict();
type Db = Awaited<ReturnType<typeof requireDb>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
async function audit(
  tx: Tx,
  tenant: string,
  actor: number,
  action: string,
  subject: string,
  before: unknown,
  after: unknown
) {
  await tx.execute(sql`
 INSERT INTO business_onboarding_audit_log(tenant_id,action,actor_id,correlation_id,subject_type,subject_ref,detail)
 VALUES(${tenant},${action},${actor},${randomUUID()},'site_operations',${subject},
 ${JSON.stringify({ before, after, result: "SUCCESS", source: "HRB" })}::jsonb)`);
}
function writable(user: { role: string }) {
  // Existing module permissions are read permissions, not a license for every member to write.
  // Delegated write roles stay closed until an explicit action permission is configured.
  if (user.role !== "admin")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "تعديل سجل المواقع والأجهزة يتطلب مدير المؤسسة",
    });
}
function translate(error: unknown): never {
  const e = error as { code?: string; cause?: { code?: string } };
  if (e.code === "23505" || e.cause?.code === "23505")
    throw new TRPCError({
      code: "CONFLICT",
      message: "رمز الموقع مسجل مسبقاً",
    });
  throw error;
}
export const siteOperationsRouter = router({
  timeline: admittedEnterpriseProcedure("admin","admin").query(async({ctx})=>{
   const db=await requireDb();
   const result=await db.execute(sql`SELECT action,actor_id AS "actorId",subject_ref AS "subjectRef",created_at AS "createdAt"
    FROM business_onboarding_audit_log WHERE tenant_id=${ctx.tenantId}
    ORDER BY created_at DESC,id DESC LIMIT 30`);
   return result.rows as Array<{action:string;actorId:number;subjectRef:string|null;createdAt:string}>;
  }),
  overview: admittedEnterpriseProcedure("dashboard", "dashboard").query(
    ({ ctx }) => operationsSnapshot(ctx.enterpriseAccess)
  ),
  listSites: sites.query(async ({ ctx }) => {
    const db = await requireDb();
    const r =
      await db.execute(sql`SELECT id,code,name,address,operating_profile AS profile FROM branches
   WHERE tenant_id=${ctx.tenantId} AND is_active=true ORDER BY name,id`);
    return r.rows as Array<{
      id: number;
      code: string;
      name: string;
      address: string | null;
      profile: z.infer<typeof profile>;
    }>;
  }),
  saveSite: sites
    .input(siteInput.extend({ id: z.number().int().positive().optional() }))
    .mutation(async ({ ctx, input }) => {
      writable(ctx.user);
      const db = await requireDb();
      try {
        return await db.transaction(async tx => {
          const before = input.id
            ? (
                await tx.execute(
                  sql`SELECT id,code,name,address,operating_profile FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.id} AND is_active=true FOR UPDATE`
                )
              ).rows[0]
            : null;
          if (input.id && !before)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "الموقع غير موجود",
            });
          const r = input.id
            ? await tx.execute(
                sql`UPDATE branches SET code=${input.code},name=${input.name},address=${input.address ?? null},operating_profile=${JSON.stringify(input.profile)}::jsonb WHERE tenant_id=${ctx.tenantId} AND id=${input.id} RETURNING id`
              )
            : await tx.execute(
                sql`INSERT INTO branches(tenant_id,code,name,address,operating_profile) VALUES(${ctx.tenantId},${input.code},${input.name},${input.address ?? null},${JSON.stringify(input.profile)}::jsonb) RETURNING id`
              );
          const id = Number(r.rows[0].id);
          await audit(
            tx,
            ctx.tenantId,
            ctx.user.id,
            input.id ? "SITE_UPDATED" : "SITE_CREATED",
            String(id),
            before,
            input
          );
          return { id };
        });
      } catch (e) {
        translate(e);
      }
    }),
  listDevices: devices
    .input(
      z.object({ siteId: z.number().int().positive().optional() }).default({})
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const r =
        await db.execute(sql`SELECT d.id,d.branch_id AS "siteId",d.name,d.device_type AS "deviceType",d.manufacturer,d.model,d.channel,
    d.connection_method AS "connectionMethod",d.last_seen_at AS "lastSeenAt",
    CASE WHEN d.last_seen_at IS NULL THEN 'UNKNOWN' WHEN d.last_seen_at < now()-interval '5 minutes' THEN 'STALE' ELSE d.verified_status END AS status,
    b.name AS "siteName"
   FROM tenant_devices d JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
   WHERE d.tenant_id=${ctx.tenantId} AND d.archived_at IS NULL AND b.is_active=true
    AND (${input.siteId ?? null}::integer IS NULL OR d.branch_id=${input.siteId ?? null})
   ORDER BY d.created_at DESC LIMIT 200`);
      return r.rows as Array<{
        id: string;
        siteId: number;
        name: string;
        deviceType: string;
        manufacturer: string | null;
        model: string | null;
        channel: number | null;
        connectionMethod: string;
        lastSeenAt: string | null;
        status: string;
        siteName: string;
      }>;
    }),
  registerDevice: devices
    .input(deviceInput)
    .mutation(async ({ ctx, input }) => {
      writable(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        const site = await tx.execute(
          sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.siteId} AND is_active=true FOR SHARE`
        );
        if (!site.rows.length)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الموقع غير موجود",
          });
        const id = randomUUID();
        await tx.execute(sql`INSERT INTO tenant_devices(id,tenant_id,branch_id,name,device_type,manufacturer,model,channel,connection_method,created_by)
    VALUES(${id},${ctx.tenantId},${input.siteId},${input.name},${input.deviceType},${input.manufacturer ?? null},${input.model ?? null},${input.channel ?? null},${input.connectionMethod},${ctx.user.id})`);
        await audit(
          tx,
          ctx.tenantId,
          ctx.user.id,
          "DEVICE_REGISTERED",
          id,
          null,
          input
        );
        return { id, status: "UNKNOWN" as const };
      });
    }),
  archiveDevice: devices
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      writable(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        const before = await tx.execute(
          sql`SELECT id,name,branch_id FROM tenant_devices WHERE tenant_id=${ctx.tenantId} AND id=${input.id} AND archived_at IS NULL FOR UPDATE`
        );
        if (!before.rows.length)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الجهاز غير موجود",
          });
        await tx.execute(
          sql`UPDATE tenant_devices SET archived_at=now() WHERE tenant_id=${ctx.tenantId} AND id=${input.id}`
        );
        await audit(
          tx,
          ctx.tenantId,
          ctx.user.id,
          "DEVICE_ARCHIVED",
          input.id,
          before.rows[0],
          { archived: true }
        );
        return { success: true };
      });
    }),
});
