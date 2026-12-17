import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { requireDb } from "./_helpers";
import { operationsSnapshot } from "../services/operationsSnapshot";
import { buildLocalSiteMaps } from "../../shared/siteMapModel";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";
import { isTenantAdminRole } from "../auth/tenantAdminRole";
import {
  DEVICE_CAPABILITIES,
  normalizeCapabilities,
} from "../../shared/deviceInventoryModel";

const sites = admittedEnterpriseProcedure("locations", "locations");
const devices = admittedEnterpriseProcedure("monitoring", "monitoring");
const siteMapRead = sites.use(async ({ ctx, next }) => {
  // A local map combines location geometry with device inventory. Requiring
  // only the locations grant would leak monitoring records to a weaker role.
  await assertEnterpriseAccess(ctx.user, "monitoring", "monitoring");
  return next({ ctx });
});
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
    zoneId: z.string().uuid().optional(),
    supplierName: z.string().trim().min(2).max(160).optional(),
    capabilities: z.array(z.enum(DEVICE_CAPABILITIES)).max(8).default([]),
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
function writable(user: { role: string; tenantRole?: string | null }) {
  // Existing module permissions are read permissions, not a license for every member to write.
  // Delegated write roles stay closed until an explicit action permission is configured.
  if (user.role !== "admin" || !isTenantAdminRole(user.tenantRole))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "تعديل سجل المواقع والأجهزة يتطلب مدير المؤسسة",
    });
}
async function assertCurrentTenantAdmin(
  tx: Tx,
  tenant: string,
  actor: number,
) {
  // The request context is server-derived, but authority can be downgraded
  // while a mutation is waiting. Lock both current database identities so the
  // authorization decision and the write commit in one serial order.
  const authority = await tx.execute(sql`
    SELECT 1
    FROM users AS actor
    JOIN tenant_memberships AS membership
      ON membership.user_open_id = actor.openid
     AND membership.tenant_id = ${tenant}
     AND membership.status = 'active'
     AND lower(btrim(membership.tenant_role)) IN (
       'admin', 'tenant_admin', 'owner', 'business_owner'
     )
    WHERE actor.id = ${actor}
      AND actor.role = 'admin'
      AND actor.status = 'active'
    FOR SHARE OF actor, membership
  `);
  if (!authority.rows[0])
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
  siteMap: siteMapRead.query(async ({ ctx }) => {
    const db = await requireDb();
    return db.transaction(async tx => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`);
    const siteRows = await tx.execute(sql`
      SELECT id, code, name, address, operating_profile AS profile
      FROM branches
      WHERE tenant_id = ${ctx.tenantId} AND is_active = true
      ORDER BY name, id
    `);
    const sessionRows = await tx.execute(sql`
      SELECT DISTINCT ON (branch_id)
        branch_id AS "siteId", session_id AS "sessionId", title, status,
        readiness_percent AS "readinessPercent", updated_at AS "updatedAt"
      FROM smart_capture_sessions
      WHERE tenant_id = ${ctx.tenantId} AND branch_id IS NOT NULL
      ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC
    `);
    const zoneRows = await tx.execute(sql`
      WITH latest AS (
        SELECT DISTINCT ON (branch_id) branch_id, session_id
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId} AND branch_id IS NOT NULL
        ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC
      )
      SELECT z.session_id AS "sessionId", z.zone_id AS "zoneId", z.floor_no AS "floorNo",
        z.name_ar AS "nameAr", z.zone_type AS "zoneType",
        z.length_m AS "lengthM", z.width_m AS "widthM", z.height_m AS "heightM",
        z.area_m2 AS "areaM2",
        z.measurement_source AS "measurementSource", z.measurement_confirmed AS "measurementConfirmed",
        z.coverage_percent AS "coveragePercent", z.audit_status AS "auditStatus",
        z.audit_report AS "auditReport"
      FROM latest l
      JOIN smart_capture_zones z
        ON z.tenant_id = ${ctx.tenantId} AND z.session_id = l.session_id
      ORDER BY z.floor_no, z.created_at
    `);
    const accessRows = await tx.execute(sql`
      WITH latest AS (
        SELECT DISTINCT ON (branch_id) branch_id, session_id
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId} AND branch_id IS NOT NULL
        ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC
      )
      SELECT t.session_id AS "sessionId", t.zone_id AS "zoneId", t.task_id AS "taskId",
        t.label_ar AS "labelAr", t.status, t.quality_status AS "qualityStatus"
      FROM latest l
      JOIN smart_capture_spatial_tasks t
        ON t.tenant_id = ${ctx.tenantId} AND t.session_id = l.session_id
      WHERE t.category = 'ACCESS'
      ORDER BY t.created_at
    `);
    const findingRows = await tx.execute(sql`
      WITH latest AS (
        SELECT DISTINCT ON (branch_id) branch_id, session_id
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId} AND branch_id IS NOT NULL
        ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC
      )
      SELECT f.session_id AS "sessionId", f.zone_id AS "zoneId", f.finding_id AS "findingId",
        f.finding_type AS "findingType", f.label_ar AS "labelAr", f.risk_level AS "riskLevel",
        f.confidence
      FROM latest l
      JOIN smart_capture_camera_findings f
        ON f.tenant_id = ${ctx.tenantId} AND f.session_id = l.session_id
      ORDER BY f.risk_level DESC, f.created_at
    `);
    const deviceRows = await tx.execute(sql`
      SELECT d.branch_id AS "siteId", d.zone_id AS "zoneId", d.id, d.name, d.device_type AS "deviceType",
        d.connection_method AS "connectionMethod",
        CASE
          WHEN d.last_seen_at IS NULL THEN 'UNKNOWN'
          WHEN d.last_seen_at < now() - interval '5 minutes' THEN 'STALE'
          ELSE d.verified_status
        END AS status
      FROM tenant_devices d
      JOIN branches b ON b.tenant_id = d.tenant_id AND b.id = d.branch_id
      WHERE d.tenant_id = ${ctx.tenantId} AND d.archived_at IS NULL AND b.is_active = true
      ORDER BY d.created_at DESC
    `);

    return buildLocalSiteMaps({
      sites: siteRows.rows.map((row: any) => ({
        id: Number(row.id), code: String(row.code), name: String(row.name),
        address: row.address == null ? null : String(row.address), profile: row.profile ?? null,
      })),
      sessions: sessionRows.rows.map((row: any) => ({
        siteId: Number(row.siteId), sessionId: String(row.sessionId), title: String(row.title),
        status: String(row.status), readinessPercent: Number(row.readinessPercent ?? 0),
        updatedAt: String(row.updatedAt),
      })),
      zones: zoneRows.rows.map((row: any) => ({
        sessionId: String(row.sessionId), zoneId: String(row.zoneId), floorNo: Number(row.floorNo),
        nameAr: String(row.nameAr), zoneType: String(row.zoneType),
        areaM2: row.areaM2 == null ? null : Number(row.areaM2),
        lengthM: row.lengthM == null ? null : Number(row.lengthM),
        widthM: row.widthM == null ? null : Number(row.widthM),
        heightM: row.heightM == null ? null : Number(row.heightM),
        measurementSource: row.measurementSource == null ? null : String(row.measurementSource),
        measurementConfirmed: Boolean(row.measurementConfirmed),
        coveragePercent: Number(row.coveragePercent ?? 0), auditStatus: String(row.auditStatus),
        auditReport: row.auditReport ?? null,
      })),
      accessPoints: accessRows.rows.map((row: any) => ({
        sessionId: String(row.sessionId), zoneId: String(row.zoneId), taskId: String(row.taskId),
        labelAr: String(row.labelAr), status: String(row.status),
        qualityStatus: row.qualityStatus == null ? null : String(row.qualityStatus),
      })),
      cameraFindings: findingRows.rows.map((row: any) => ({
        sessionId: String(row.sessionId), zoneId: String(row.zoneId), findingId: String(row.findingId),
        findingType: String(row.findingType), labelAr: String(row.labelAr),
        riskLevel: String(row.riskLevel), confidence: Number(row.confidence ?? 0),
      })),
      devices: deviceRows.rows.map((row: any) => ({
        siteId: Number(row.siteId),
        zoneId: row.zoneId == null ? null : String(row.zoneId),
        id: String(row.id), name: String(row.name),
        deviceType: String(row.deviceType), connectionMethod: String(row.connectionMethod),
        status: String(row.status),
      })),
    });
    });
  }),

  saveSite: sites
    .input(siteInput.extend({ id: z.number().int().positive().optional() }))
    .mutation(async ({ ctx, input }) => {
      writable(ctx.user);
      const db = await requireDb();
      try {
        return await db.transaction(async tx => {
          await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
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
                sql`INSERT INTO branches(tenant_id,code,name,address,operating_profile) VALUES(${ctx.tenantId},${input.code},${input.name},${input.address ?? null},${JSON.stringify(input.profile)}::jsonb)
                    ON CONFLICT (tenant_id,code) WHERE code IS NOT NULL DO NOTHING RETURNING id`
              );
          if (!input.id && !r.rows.length) {
            // The unique tenant/code index serializes simultaneous creates.
            // Recover a lost response only for the same active site and exact content.
            const previous = await tx.execute(sql`
              SELECT id FROM branches
              WHERE tenant_id=${ctx.tenantId} AND code=${input.code}
                AND name=${input.name} AND is_active=true
                AND COALESCE(address, '')=${input.address ?? ""}
                AND operating_profile=${JSON.stringify(input.profile)}::jsonb
              FOR SHARE
            `);
            if (previous.rows[0]) return { id: Number(previous.rows[0].id), reused: true };
            throw new TRPCError({ code: "CONFLICT", message: "رمز الموقع مسجل مسبقاً ببيانات مختلفة أو لموقع غير نشط" });
          }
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
        await db.execute(sql`WITH latest AS (
    SELECT DISTINCT ON (branch_id) branch_id, session_id
    FROM smart_capture_sessions
    WHERE tenant_id=${ctx.tenantId} AND branch_id IS NOT NULL
    ORDER BY branch_id, updated_at DESC, created_at DESC, session_id DESC
   )
   SELECT d.id,d.branch_id AS "siteId",d.zone_id AS "zoneId",d.name,d.device_type AS "deviceType",d.manufacturer,d.model,d.channel,
    d.supplier_name AS "supplierName",d.capabilities,d.capability_source AS "capabilitySource",
    d.connection_method AS "connectionMethod",
    CASE
      WHEN d.protocol_status='VERIFIED'
       AND d.protocol_verified_at IS NOT NULL
       AND d.protocol_verified_at >= now()-interval '24 hours'
       AND d.protocol_verified_at <= now()+interval '5 minutes'
      THEN 'VERIFIED'
      WHEN d.protocol_status='FAILED' THEN 'FAILED'
      ELSE 'UNVERIFIED'
    END AS "protocolStatus",
    CASE
      WHEN d.protocol_status='VERIFIED'
       AND d.protocol_verified_at IS NOT NULL
       AND d.protocol_verified_at >= now()-interval '24 hours'
       AND d.protocol_verified_at <= now()+interval '5 minutes'
      THEN d.protocol_verified_at
      ELSE NULL
    END AS "protocolVerifiedAt",
    (
      d.capability_source='PROBED'
      AND d.protocol_status='VERIFIED'
      AND d.protocol_verified_at IS NOT NULL
      AND d.protocol_verified_at >= now()-interval '24 hours'
      AND d.protocol_verified_at <= now()+interval '5 minutes'
    ) AS "capabilitiesVerified",
    d.last_seen_at AS "lastSeenAt",
    CASE WHEN d.last_seen_at IS NULL THEN 'UNKNOWN' WHEN d.last_seen_at < now()-interval '5 minutes' THEN 'STALE' ELSE d.verified_status END AS status,
    b.name AS "siteName",z.name_ar AS "zoneName",
    CASE
      WHEN d.zone_id IS NULL THEN 'UNMAPPED'
      WHEN z.zone_id IS NOT NULL THEN 'CURRENT'
      ELSE 'STALE'
    END AS "zoneBindingStatus"
   FROM tenant_devices d JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
   LEFT JOIN latest l ON l.branch_id=d.branch_id
   LEFT JOIN smart_capture_zones z
     ON z.tenant_id=d.tenant_id AND z.zone_id=d.zone_id AND z.session_id=l.session_id
   WHERE d.tenant_id=${ctx.tenantId} AND d.archived_at IS NULL AND b.is_active=true
    AND (${input.siteId ?? null}::integer IS NULL OR d.branch_id=${input.siteId ?? null})
   ORDER BY d.created_at DESC LIMIT 200`);
      return r.rows as Array<{
        id: string;
        siteId: number;
        zoneId: string | null;
        zoneName: string | null;
        zoneBindingStatus: "CURRENT" | "STALE" | "UNMAPPED";
        name: string;
        deviceType: string;
        manufacturer: string | null;
        model: string | null;
        channel: number | null;
        supplierName: string | null;
        capabilities: string[];
        capabilitySource: "DECLARED" | "PROBED";
        capabilitiesVerified: boolean;
        connectionMethod: string;
        protocolStatus: "UNVERIFIED" | "VERIFIED" | "FAILED";
        protocolVerifiedAt: string | null;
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
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
        const site = await tx.execute(
          sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.siteId} AND is_active=true FOR SHARE`
        );
        if (!site.rows.length)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الموقع غير موجود",
          });
        if (input.zoneId) {
          const zone = await tx.execute(sql`
            SELECT z.zone_id
            FROM smart_capture_zones z
            JOIN smart_capture_sessions s
              ON s.tenant_id=z.tenant_id AND s.session_id=z.session_id
            WHERE z.tenant_id=${ctx.tenantId}
              AND z.zone_id=${input.zoneId}
              AND s.branch_id=${input.siteId}
              AND s.session_id = (
                SELECT latest.session_id
                FROM smart_capture_sessions latest
                WHERE latest.tenant_id=${ctx.tenantId}
                  AND latest.branch_id=${input.siteId}
                ORDER BY latest.updated_at DESC, latest.created_at DESC, latest.session_id DESC
                LIMIT 1
              )
            FOR SHARE
          `);
          if (!zone.rows.length)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "المنطقة غير موجودة في الموقع المحدد",
            });
        }
        const id = randomUUID();
        const capabilities = normalizeCapabilities(input.capabilities);
        await tx.execute(sql`INSERT INTO tenant_devices(
          id,tenant_id,branch_id,zone_id,name,device_type,manufacturer,model,channel,
          supplier_name,capabilities,capability_source,connection_method,protocol_status,created_by
        ) VALUES(
          ${id},${ctx.tenantId},${input.siteId},${input.zoneId ?? null},${input.name},${input.deviceType},
          ${input.manufacturer ?? null},${input.model ?? null},${input.channel ?? null},
          ${input.supplierName ?? null},${JSON.stringify(capabilities)}::jsonb,'DECLARED',
          ${input.connectionMethod},'UNVERIFIED',${ctx.user.id}
        )`);
        await audit(
          tx,
          ctx.tenantId,
          ctx.user.id,
          "DEVICE_REGISTERED",
          id,
          null,
          input
        );
        return {
          id,
          status: "UNKNOWN" as const,
          protocolStatus: "UNVERIFIED" as const,
        };
      });
    }),
  archiveDevice: devices
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      writable(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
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


