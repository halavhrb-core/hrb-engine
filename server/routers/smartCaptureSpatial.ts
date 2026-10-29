import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  createPresignedUpload,
  getStoredObjectBuffer,
  verifyStoredObject,
} from "../storage";
import { hrbVisionAnalysis } from "../_core/visionProvider";
import { hrbChatCompletion } from "../_core/aiProviderAdapter";
import { assertUserConsent } from "../_core/legalDataAdmission";
import { createSmartCaptureMultipartUploadService } from "../smartCaptureMultipartUpload";
import {
  calculateMeasurementAccuracy,
  calculateRectangularAreaM2,
  isPersistedMeasurementCalibrationValid,
  MEASUREMENT_SOURCES,
  normalizeMeasurementDimensions,
  requiresSensorCalibration,
} from "../../shared/measurementAccuracy";

const SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const multipartUploads = createSmartCaptureMultipartUploadService();

type ZoneSeed = {
  floorNo: number;
  nameAr: string;
  zoneType: string;
  indoor: boolean;
  criticality: "LOW" | "NORMAL" | "HIGH" | "CRITICAL";
  requiresDimensions: boolean;
  confidence?: number;
};

type TaskSpec = {
  key: string;
  category:
    | "OVERVIEW"
    | "BOUNDARY"
    | "CEILING"
    | "FLOOR"
    | "ACCESS"
    | "CAMERA"
    | "ASSET"
    | "INVENTORY"
    | "SAFETY"
    | "UTILITY"
    | "PROCESS"
    | "IRRIGATION";
  labelAr: string;
  instructionAr: string;
};

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "DATABASE_UNAVAILABLE",
    });
  }
  return db;
}

function parseJsonObject(text: string): Record<string, any> {
  const cleaned = text
    .trim()
    .replace(/^\`\`\`json\s*/i, "")
    .replace(/^\`\`\`\s*/i, "")
    .replace(/\s*\`\`\`$/i, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1));
  }
  throw new Error("SMART_CAPTURE_AI_JSON_REQUIRED");
}

function taskPlan(zone: { zoneType: string; indoor: boolean }): TaskSpec[] {
  const tasks: TaskSpec[] = zone.indoor
    ? [
        {
          key: "overview",
          category: "OVERVIEW",
          labelAr: "لقطة عامة للمنطقة",
          instructionAr:
            "قف عند المدخل أو أوسع نقطة وصوّر المنطقة كاملة بزاوية واسعة بحيث تظهر حدودها الرئيسية.",
        },
        {
          key: "left_boundary",
          category: "BOUNDARY",
          labelAr: "الجهة اليسرى",
          instructionAr:
            "صوّر الجدار أو الحد الأيسر كاملًا من أقصى زاوية ممكنة.",
        },
        {
          key: "right_boundary",
          category: "BOUNDARY",
          labelAr: "الجهة اليمنى",
          instructionAr:
            "صوّر الجدار أو الحد الأيمن كاملًا من أقصى زاوية ممكنة.",
        },
        {
          key: "opposite_boundary",
          category: "BOUNDARY",
          labelAr: "الجهة المقابلة",
          instructionAr:
            "صوّر الجهة المقابلة للمدخل كاملة مع الأبواب والممرات المتصلة.",
        },
        {
          key: "ceiling",
          category: "CEILING",
          labelAr: "السقف والارتفاع",
          instructionAr:
            "صوّر السقف ونقاط الإنارة والتمديدات والارتفاع العام بوضوح.",
        },
        {
          key: "floor",
          category: "FLOOR",
          labelAr: "الأرضية ومسار الحركة",
          instructionAr: "صوّر الأرضية ومسارات الحركة والعوائق وممرات التشغيل.",
        },
        {
          key: "access",
          category: "ACCESS",
          labelAr: "المداخل والمخارج",
          instructionAr:
            "صوّر جميع المداخل والمخارج والأبواب المؤدية إلى مناطق أخرى.",
        },
        {
          key: "camera_coverage",
          category: "CAMERA",
          labelAr: "الكاميرات ومجال الرؤية",
          instructionAr:
            "صوّر أماكن كاميرات المراقبة الظاهرة واتجاه كل كاميرا والمنطقة التي تواجهها.",
        },
      ]
    : [
        {
          key: "overview",
          category: "OVERVIEW",
          labelAr: "لقطة عامة للمساحة",
          instructionAr:
            "صوّر المساحة الخارجية كاملة من أعلى أو أوسع نقطة متاحة.",
        },
        {
          key: "north_side",
          category: "BOUNDARY",
          labelAr: "الحد الأول",
          instructionAr: "صوّر الحد الأول للمساحة من بدايته إلى نهايته.",
        },
        {
          key: "south_side",
          category: "BOUNDARY",
          labelAr: "الحد المقابل",
          instructionAr: "صوّر الحد المقابل كاملًا من بدايته إلى نهايته.",
        },
        {
          key: "east_side",
          category: "BOUNDARY",
          labelAr: "الجانب الثالث",
          instructionAr: "صوّر الجانب الثالث كاملًا مع أي بوابات أو عوائق.",
        },
        {
          key: "west_side",
          category: "BOUNDARY",
          labelAr: "الجانب الرابع",
          instructionAr: "صوّر الجانب الرابع كاملًا مع أي بوابات أو عوائق.",
        },
        {
          key: "access",
          category: "ACCESS",
          labelAr: "المداخل ومسارات الوصول",
          instructionAr:
            "صوّر جميع بوابات الدخول والخروج ومسارات المركبات والأفراد.",
        },
        {
          key: "camera_coverage",
          category: "CAMERA",
          labelAr: "الكاميرات والتغطية الخارجية",
          instructionAr:
            "صوّر جميع الكاميرات الظاهرة واتجاهاتها ومناطق الظل المحتملة.",
        },
      ];

  const t = zone.zoneType.toLowerCase();
  if (/(production|factory|workshop|manufactur|انتاج|إنتاج|مصنع)/i.test(t)) {
    tasks.push({
      key: "process_assets",
      category: "PROCESS",
      labelAr: "خط التشغيل والمعدات",
      instructionAr:
        "صوّر تسلسل خط التشغيل والمعدات الرئيسية ونقاط دخول وخروج المواد.",
    });
  }
  if (/(warehouse|storage|inventory|stock|مستودع|مخزون)/i.test(t)) {
    tasks.push({
      key: "inventory_assets",
      category: "INVENTORY",
      labelAr: "المخزون والأرفف",
      instructionAr:
        "صوّر الأرفف والمخزون من زاوية تسمح بتقدير الكميات الظاهرة ومسارات الوصول.",
    });
  }
  if (/(field|farm|irrigation|مزرعة|حقل|زراعة)/i.test(t)) {
    tasks.push({
      key: "irrigation",
      category: "IRRIGATION",
      labelAr: "الري والخدمات الزراعية",
      instructionAr:
        "صوّر المحور أو شبكة الري والمضخة والخزان ومصدر الطاقة إن وجدت.",
    });
  }
  if (/(construction|site|building|إنشاء|بناء|مقاول)/i.test(t)) {
    tasks.push({
      key: "construction_safety",
      category: "SAFETY",
      labelAr: "السلامة وحالة التنفيذ",
      instructionAr:
        "صوّر الحواف المفتوحة والسقالات ومسارات العمال والمواد ومناطق الخطر الظاهرة.",
    });
  }
  return tasks;
}

async function insertTasks(
  tx: any,
  tenantId: string,
  sessionId: string,
  zoneId: string,
  zone: { zoneType: string; indoor: boolean }
) {
  const tasks = taskPlan(zone);
  for (const task of tasks) {
    await tx.execute(sql`
      INSERT INTO smart_capture_spatial_tasks (
        task_id, tenant_id, session_id, zone_id, task_key, category,
        label_ar, instruction_ar, required
      ) VALUES (
        ${crypto.randomUUID()}::uuid, ${tenantId}, ${sessionId}::uuid,
        ${zoneId}::uuid, ${task.key}, ${task.category},
        ${task.labelAr}, ${task.instructionAr}, true
      )
      ON CONFLICT (tenant_id, zone_id, task_key) DO NOTHING
    `);
  }
}

async function refreshReadiness(
  tenantId: string,
  sessionId: string
): Promise<{
  structurePercent: number;
  coveragePercent: number;
  measurementPercent: number;
  auditPercent: number;
  readinessPercent: number;
}> {
  const db = await requireDb();
  const s = await db.execute(sql`
    SELECT structure_confirmed
    FROM smart_capture_sessions
    WHERE tenant_id = ${tenantId} AND session_id = ${sessionId}::uuid
    LIMIT 1
  `);
  const structurePercent = (s.rows[0] as any)?.structure_confirmed ? 100 : 0;

  const coverageResult = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE required = true)::int AS required_count,
      COUNT(*) FILTER (
        WHERE required = true AND status = 'CAPTURED' AND quality_status = 'ACCEPTED'
      )::int AS captured_count
    FROM smart_capture_spatial_tasks
    WHERE tenant_id = ${tenantId} AND session_id = ${sessionId}::uuid
  `);
  const c = coverageResult.rows[0] as any;
  const required = Number(c?.required_count ?? 0);
  const captured = Number(c?.captured_count ?? 0);
  const coveragePercent =
    required > 0 ? Math.round((captured / required) * 10000) / 100 : 0;

  const measureResult = await db.execute(sql`
    SELECT
      session_id, zone_id, indoor, measurement_confirmed,
      length_m, width_m, height_m, area_m2, measurement_source, audit_report
    FROM smart_capture_zones
    WHERE tenant_id = ${tenantId}
      AND session_id = ${sessionId}::uuid
      AND requires_dimensions = true
  `);
  const measurementRows = measureResult.rows as any[];
  const measureRequired = measurementRows.length;
  const measureComplete = measurementRows.filter(row =>
    Boolean(row.measurement_confirmed) &&
    row.length_m != null &&
    row.width_m != null &&
    (!row.indoor || row.height_m != null) &&
    isPersistedMeasurementCalibrationValid(
      row.measurement_source,
      row.audit_report,
      {
        sessionId: String(row.session_id),
        zoneId: String(row.zone_id),
        dimensions: {
          lengthM: Number(row.length_m),
          widthM: Number(row.width_m),
          heightM: row.height_m == null ? null : Number(row.height_m),
          areaM2: Number(row.area_m2),
        },
      },
    )
  ).length;
  const measurementPercent =
    measureRequired > 0
      ? Math.round((measureComplete / measureRequired) * 10000) / 100
      : 100;

  const auditResult = await db.execute(sql`
    SELECT
      COUNT(*)::int AS zone_count,
      COUNT(*) FILTER (WHERE audit_status = 'PASS')::int AS passed_count
    FROM smart_capture_zones
    WHERE tenant_id = ${tenantId} AND session_id = ${sessionId}::uuid
  `);
  const a = auditResult.rows[0] as any;
  const zoneCount = Number(a?.zone_count ?? 0);
  const passedCount = Number(a?.passed_count ?? 0);
  const auditPercent =
    zoneCount > 0 ? Math.round((passedCount / zoneCount) * 10000) / 100 : 0;

  const readinessPercent =
    Math.round(
      (structurePercent * 0.1 +
        coveragePercent * 0.4 +
        measurementPercent * 0.25 +
        auditPercent * 0.25) *
        100
    ) / 100;

  await db.execute(sql`
    UPDATE smart_capture_sessions
    SET
      structure_percent = ${structurePercent},
      spatial_coverage_percent = ${coveragePercent},
      measurement_percent = ${measurementPercent},
      gap_audit_percent = ${auditPercent},
      readiness_percent = ${readinessPercent},
      status = CASE
        WHEN status IN ('ANALYZING', 'COMPLETED') THEN status
        WHEN ${readinessPercent} >= 100 THEN 'READY_FOR_ANALYSIS'
        WHEN discovery_status = 'DISCOVERED' THEN 'IN_PROGRESS'
        ELSE status
      END,
      updated_at = NOW()
    WHERE tenant_id = ${tenantId} AND session_id = ${sessionId}::uuid
  `);

  return {
    structurePercent,
    coveragePercent,
    measurementPercent,
    auditPercent,
    readinessPercent,
  };
}

async function zoneImages(tenantId: string, sessionId: string, zoneId: string) {
  const db = await requireDb();
  const result = await db.execute(sql`
    SELECT label_ar, storage_key, content_type
    FROM smart_capture_spatial_tasks
    WHERE tenant_id = ${tenantId}
      AND session_id = ${sessionId}::uuid
      AND zone_id = ${zoneId}::uuid
      AND status = 'CAPTURED'
      AND quality_status = 'ACCEPTED'
      AND storage_key IS NOT NULL
    ORDER BY created_at ASC
    LIMIT 18
  `);
  const images: Array<{
    label: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    base64: string;
  }> = [];
  for (const row of result.rows as any[]) {
    const buffer = await getStoredObjectBuffer(row.storage_key);
    if (buffer.length > 8 * 1024 * 1024) {
      throw new Error("SMART_CAPTURE_IMAGE_TOO_LARGE");
    }
    images.push({
      label: String(row.label_ar),
      mimeType: row.content_type,
      base64: buffer.toString("base64"),
    });
  }
  return images;
}

function asArray(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

async function runVisionAnalysis(
  input: Parameters<typeof hrbVisionAnalysis>[0]
) {
  try {
    return await hrbVisionAnalysis(input);
  } catch (error) {
    const message = String((error as Error)?.message ?? "");
    if (message.startsWith("VISION_PROVIDER_RATE_LIMITED")) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "SMART_CAPTURE_AI_RATE_LIMITED",
      });
    }
    if (message.startsWith("HRB_VISION_PROVIDER_NOT_CONFIGURED")) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "SMART_CAPTURE_AI_NOT_CONFIGURED",
      });
    }
    if (message.startsWith("AI_EXTERNAL_PROCESSING_BLOCKED")) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "SMART_CAPTURE_AI_APPROVAL_REQUIRED",
      });
    }
    throw error;
  }
}

export const smartCaptureSpatialRouter = router({
  discover: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        externalProcessingApproved: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertUserConsent(
        ctx.tenantId,
        Number(ctx.user.id),
        "ai_external_processing"
      );
      const sessionResult = await db.execute(sql`
        SELECT title, target_type, structure_confirmed
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        LIMIT 1
      `);
      const session = sessionResult.rows[0] as any;
      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_SESSION_NOT_FOUND",
        });
      }
      if (session.structure_confirmed) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_STRUCTURE_ALREADY_CONFIRMED",
        });
      }

      const baseline = await db.execute(sql`
        SELECT label_ar, storage_key, content_type
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND required = true
          AND status = 'CAPTURED'
          AND storage_key IS NOT NULL
        ORDER BY sequence_no ASC
        LIMIT 12
      `);
      const requiredCount = await db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE required = true)::int AS required_count,
          COUNT(*) FILTER (WHERE required = true AND status = 'CAPTURED')::int AS captured_count
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      const rc = requiredCount.rows[0] as any;
      if (
        Number(rc?.required_count ?? 0) === 0 ||
        Number(rc?.captured_count ?? 0) < Number(rc?.required_count ?? 0)
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_BASELINE_INCOMPLETE",
        });
      }

      const images = [];
      for (const row of baseline.rows as any[]) {
        const buffer = await getStoredObjectBuffer(row.storage_key);
        images.push({
          label: String(row.label_ar),
          mimeType: row.content_type as
            "image/jpeg" | "image/png" | "image/webp",
          base64: buffer.toString("base64"),
        });
      }

      const result = await runVisionAnalysis({
        tenantId: ctx.tenantId,
        userId: String(ctx.user.id),
        externalProcessingApproved: input.externalProcessingApproved,
        images,
        prompt: `
أنت محرك اكتشاف بنية الموقع في HRB Smart Spatial Capture.
اسم الموقع: ${session.title}
تصنيف العميل: ${session.target_type}

استخرج فقط المناطق والأدوار التي توجد عليها أدلة بصرية في الصور. لا تخمّن غرفاً مخفية.
المستودع الكبير قد يكون مساحة واحدة أو عدة مناطق أو دورين. المصنع قد يحتوي مستودعاً ومحلاً وغرف إنتاج وحوشاً.
المنزل وموقع البناء والمنشأة التجارية يجب تقسيمها إلى أدوار ومساحات مستقلة قابلة للتصوير والقياس.

أعد JSON فقط:
{
  "floors": [
    {
      "floor_no": 0,
      "zones": [
        {
          "name_ar": "اسم المنطقة",
          "zone_type": "warehouse|production|room|shop|yard|office|field|utility|construction|other",
          "indoor": true,
          "criticality": "LOW|NORMAL|HIGH|CRITICAL",
          "requires_dimensions": true,
          "confidence": 0.0,
          "evidence_ar": "ما الذي أثبت وجود المنطقة"
        }
      ]
    }
  ],
  "baseline_sufficient": true,
  "baseline_issue_ar": "",
  "duplicate_or_redundant_views": [],
  "uncertain_or_hidden_areas": ["مساحات يجب على العميل تأكيد وجودها أو عدمها"],
  "confidence": 0.0
}

لا تعتبر البنية كاملة. دورك اكتشاف أولي، ويجب أن يؤكد العميل أنه مرّ على جميع الأدوار والمساحات.
        `.trim(),
      });

      const parsed = parseJsonObject(result.text);
      if (parsed.baseline_sufficient === false) {
        const issue = String(
          parsed.baseline_issue_ar ?? "لقطات الاكتشاف غير كافية"
        ).slice(0, 240);
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `SMART_CAPTURE_BASELINE_INSUFFICIENT:${issue}`,
        });
      }
      const seeds: ZoneSeed[] = [];
      for (const floor of asArray(parsed.floors)) {
        const floorNo = Number.isFinite(Number(floor?.floor_no))
          ? Number(floor.floor_no)
          : 0;
        for (const zone of asArray(floor?.zones)) {
          const nameAr = String(zone?.name_ar ?? "").trim();
          if (!nameAr) continue;
          seeds.push({
            floorNo,
            nameAr: nameAr.slice(0, 200),
            zoneType: String(zone?.zone_type ?? "other").slice(0, 40),
            indoor: zone?.indoor !== false,
            criticality: ["LOW", "NORMAL", "HIGH", "CRITICAL"].includes(
              zone?.criticality
            )
              ? zone.criticality
              : "NORMAL",
            requiresDimensions: zone?.requires_dimensions !== false,
            confidence: Number(zone?.confidence ?? 0),
          });
        }
      }
      if (seeds.length === 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_STRUCTURE_NOT_DETECTED",
        });
      }

      await db.transaction(async tx => {
        await tx.execute(sql`
          DELETE FROM smart_capture_zones
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);
        for (const seed of seeds) {
          const zoneId = crypto.randomUUID();
          await tx.execute(sql`
            INSERT INTO smart_capture_zones (
              zone_id, tenant_id, session_id, floor_no, zone_type, name_ar,
              indoor, criticality, requires_dimensions, ai_discovered, user_confirmed
            ) VALUES (
              ${zoneId}::uuid, ${ctx.tenantId}, ${input.sessionId}::uuid,
              ${seed.floorNo}, ${seed.zoneType}, ${seed.nameAr},
              ${seed.indoor}, ${seed.criticality}, ${seed.requiresDimensions},
              true, false
            )
          `);
          await insertTasks(tx, ctx.tenantId, input.sessionId, zoneId, seed);
        }
        await tx.execute(sql`
          UPDATE smart_capture_sessions
          SET
            discovery_status = 'DISCOVERED',
            discovery_report = ${JSON.stringify(parsed)}::jsonb,
            structure_confirmed = false,
            declared_zone_count = ${seeds.length},
            declared_floor_count = ${new Set(seeds.map(z => z.floorNo)).size},
            structure_percent = 0,
            readiness_percent = 0,
            status = 'IN_PROGRESS',
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);
      });

      return {
        success: true,
        zonesDiscovered: seeds.length,
        uncertainAreas: asArray(parsed.uncertain_or_hidden_areas),
        aiConfidence: Number(parsed.confidence ?? 0),
        correlationId: result.correlationId,
      };
    }),

  addZone: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        floorNo: z.number().int().min(-5).max(200),
        nameAr: z.string().trim().min(2).max(200),
        zoneType: z.string().trim().min(2).max(40),
        indoor: z.boolean(),
        requiresDimensions: z.boolean().default(true),
        criticality: z
          .enum(["LOW", "NORMAL", "HIGH", "CRITICAL"])
          .default("NORMAL"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const zoneId = crypto.randomUUID();
      await db.transaction(async tx => {
        await tx.execute(sql`
          INSERT INTO smart_capture_zones (
            zone_id, tenant_id, session_id, floor_no, zone_type, name_ar,
            indoor, criticality, requires_dimensions, ai_discovered, user_confirmed
          ) VALUES (
            ${zoneId}::uuid, ${ctx.tenantId}, ${input.sessionId}::uuid,
            ${input.floorNo}, ${input.zoneType}, ${input.nameAr},
            ${input.indoor}, ${input.criticality}, ${input.requiresDimensions},
            false, true
          )
        `);
        await insertTasks(tx, ctx.tenantId, input.sessionId, zoneId, input);
        await tx.execute(sql`
          UPDATE smart_capture_sessions
          SET structure_confirmed = false, structure_attested_at = NULL, updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);
      });
      return {
        zoneId,
        ...(await refreshReadiness(ctx.tenantId, input.sessionId)),
      };
    }),

  removeZone: admittedTenantProcedure
    .input(
      z.object({ sessionId: z.string().uuid(), zoneId: z.string().uuid() })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db.execute(sql`
        DELETE FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND zone_id = ${input.zoneId}::uuid
      `);
      await db.execute(sql`
        UPDATE smart_capture_sessions
        SET structure_confirmed = false, structure_attested_at = NULL, updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      return {
        success: true,
        ...(await refreshReadiness(ctx.tenantId, input.sessionId)),
      };
    }),

  confirmStructure: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        floorCount: z.number().int().min(1).max(200),
        zoneCount: z.number().int().min(1).max(2000),
        attestedAllAreasVisited: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT COUNT(*)::int AS zone_count,
               COUNT(DISTINCT floor_no)::int AS floor_count
        FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      const row = result.rows[0] as any;
      const actualZones = Number(row?.zone_count ?? 0);
      const actualFloors = Number(row?.floor_count ?? 0);
      if (actualZones !== input.zoneCount || input.floorCount < actualFloors) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_STRUCTURE_COUNT_MISMATCH",
        });
      }
      await db.execute(sql`
        UPDATE smart_capture_zones
        SET user_confirmed = true, updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      await db.execute(sql`
        UPDATE smart_capture_sessions
        SET
          structure_confirmed = true,
          structure_attested_at = NOW(),
          declared_floor_count = ${input.floorCount},
          declared_zone_count = ${input.zoneCount},
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      return {
        success: true,
        ...(await refreshReadiness(ctx.tenantId, input.sessionId)),
      };
    }),

  saveMeasurements: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        zoneId: z.string().uuid(),
        lengthM: z.number().positive().max(100000),
        widthM: z.number().positive().max(100000),
        heightM: z.number().positive().max(1000).optional(),
        source: z.enum(MEASUREMENT_SOURCES),
        referenceLengthM: z.number().positive().max(1000).optional(),
        observedReferenceLengthM: z.number().positive().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const zone = await db.execute(sql`
        SELECT indoor
        FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND zone_id = ${input.zoneId}::uuid
        LIMIT 1
      `);
      const row = zone.rows[0] as any;
      if (!row) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_ZONE_NOT_FOUND",
        });
      }
      if (row.indoor && !input.heightM) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_INDOOR_HEIGHT_REQUIRED",
        });
      }
      const hasReference = input.referenceLengthM != null;
      const hasObservedReference = input.observedReferenceLengthM != null;
      if (hasReference !== hasObservedReference) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_CALIBRATION_REFERENCE_PAIR_REQUIRED",
        });
      }
      if (requiresSensorCalibration(input.source) && !hasReference) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_SENSOR_CALIBRATION_REQUIRED",
        });
      }

      const measurementAccuracy =
        hasReference && hasObservedReference
          ? calculateMeasurementAccuracy(
              input.referenceLengthM!,
              input.observedReferenceLengthM!,
            )
          : null;
      if (measurementAccuracy && !measurementAccuracy.withinTolerance) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_CALIBRATION_ERROR_TOO_HIGH",
        });
      }

      const area = calculateRectangularAreaM2(input.lengthM, input.widthM);
      const persistedDimensions = normalizeMeasurementDimensions({
        lengthM: input.lengthM,
        widthM: input.widthM,
        heightM: input.heightM ?? null,
        areaM2: area,
      });
      const calibrationJson = measurementAccuracy
        ? JSON.stringify({
            source: input.source,
            unit: "m",
            sessionId: input.sessionId.toLowerCase(),
            zoneId: input.zoneId.toLowerCase(),
            dimensions: persistedDimensions,
            ...measurementAccuracy,
            verifiedAt: new Date().toISOString(),
          })
        : null;
      const updated = await db.transaction(async tx => {
        const session = await tx.execute(sql`
          SELECT s.session_id, s.status, s.final_report
          FROM smart_capture_sessions AS s
          WHERE s.tenant_id = ${ctx.tenantId}
            AND s.session_id = ${input.sessionId}::uuid
          FOR UPDATE OF s
        `);
        const current = session.rows[0] as any;
        if (
          !current ||
          current.status === "ANALYZING" ||
          current.status === "COMPLETED" ||
          current.final_report != null
        ) {
          return null;
        }
        return tx.execute(sql`
          UPDATE smart_capture_zones
          SET
            length_m = ${input.lengthM},
            width_m = ${input.widthM},
            height_m = ${input.heightM ?? null},
            area_m2 = ${area},
            measurement_source = ${input.source},
            measurement_confirmed = true,
            audit_report = CASE
              WHEN ${calibrationJson} IS NULL
                THEN COALESCE(audit_report, '{}'::jsonb) - 'measurementCalibration'
              ELSE
                (COALESCE(audit_report, '{}'::jsonb) - 'measurementCalibration')
                || jsonb_build_object(
                  'measurementCalibration',
                  ${calibrationJson}::jsonb
                )
            END,
            audit_status = 'NOT_RUN',
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
            AND zone_id = ${input.zoneId}::uuid
          RETURNING zone_id
        `);
      });
      if (!updated?.rows[0]) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_MEASUREMENTS_LOCKED_FOR_ANALYSIS",
        });
      }
      return {
        areaM2: area,
        measurementAccuracy,
        ...(await refreshReadiness(ctx.tenantId, input.sessionId)),
      };
    }),

  beginMultipartTask: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        zoneId: z.string().uuid(),
        taskId: z.string().uuid(),
        contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        contentLength: z.number().int().positive().max(8 * 1024 * 1024),
      }),
    )
    .mutation(({ ctx, input }) =>
      multipartUploads.begin({
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        captureSessionId: input.sessionId,
        zoneId: input.zoneId,
        taskId: input.taskId,
        contentType: input.contentType,
        contentLength: input.contentLength,
      }),
    ),

  resumeMultipartTask: admittedTenantProcedure
    .input(z.object({ uploadSessionId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      multipartUploads.resume({
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        uploadSessionId: input.uploadSessionId,
      }),
    ),

  presignMultipartPart: admittedTenantProcedure
    .input(
      z.object({
        uploadSessionId: z.string().uuid(),
        partNumber: z.number().int().min(1).max(10000),
      }),
    )
    .mutation(({ ctx, input }) =>
      multipartUploads.presignPart({
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        uploadSessionId: input.uploadSessionId,
        partNumber: input.partNumber,
      }),
    ),

  completeMultipartTask: admittedTenantProcedure
    .input(z.object({ uploadSessionId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      multipartUploads.complete({
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        uploadSessionId: input.uploadSessionId,
      }),
    ),

  abortMultipartTask: admittedTenantProcedure
    .input(z.object({ uploadSessionId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      multipartUploads.abort({
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        uploadSessionId: input.uploadSessionId,
      }),
    ),

  presignTask: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        zoneId: z.string().uuid(),
        taskId: z.string().uuid(),
        contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        contentLength: z
          .number()
          .int()
          .positive()
          .max(8 * 1024 * 1024),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (!SAFE_IMAGE_TYPES.has(input.contentType)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_UNSUPPORTED_IMAGE",
        });
      }
      const taskResult = await db.execute(sql`
        SELECT task_key
        FROM smart_capture_spatial_tasks
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND zone_id = ${input.zoneId}::uuid
          AND task_id = ${input.taskId}::uuid
        LIMIT 1
      `);
      const task = taskResult.rows[0] as any;
      if (!task) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_TASK_NOT_FOUND",
        });
      }
      const ext =
        input.contentType === "image/png"
          ? "png"
          : input.contentType === "image/webp"
            ? "webp"
            : "jpg";
      const result = await createPresignedUpload({
        key: `tenants/${ctx.tenantId}/smart-capture/${input.sessionId}/zones/${input.zoneId}/${task.task_key}.${ext}`,
        contentType: input.contentType,
      });
      await db.execute(sql`
        UPDATE smart_capture_spatial_tasks
        SET
          status = 'UPLOAD_PENDING',
          storage_key = ${result.key},
          content_type = ${input.contentType},
          declared_size_bytes = ${input.contentLength},
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND task_id = ${input.taskId}::uuid
      `);
      return {
        uploadUrl: result.uploadUrl,
        storageKey: result.key,
        requiredHeaders: result.requiredHeaders,
        expiresInSeconds: result.expiresInSeconds,
      };
    }),

  confirmTask: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        zoneId: z.string().uuid(),
        taskId: z.string().uuid(),
        storageKey: z.string().min(1).max(500),
        externalProcessingApproved: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertUserConsent(
        ctx.tenantId,
        Number(ctx.user.id),
        "ai_external_processing"
      );
      const prefix = `tenants/${ctx.tenantId}/smart-capture/${input.sessionId}/zones/${input.zoneId}/`;
      if (
        !input.storageKey.startsWith(prefix) ||
        input.storageKey.includes("..")
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "SMART_CAPTURE_INVALID_STORAGE_KEY",
        });
      }

      const taskResult = await db.execute(sql`
        SELECT
          t.storage_key, t.content_type, t.declared_size_bytes,
          t.label_ar, t.instruction_ar, z.name_ar AS zone_name_ar
        FROM smart_capture_spatial_tasks t
        JOIN smart_capture_zones z
          ON z.tenant_id = t.tenant_id AND z.zone_id = t.zone_id
        WHERE t.tenant_id = ${ctx.tenantId}
          AND t.session_id = ${input.sessionId}::uuid
          AND t.zone_id = ${input.zoneId}::uuid
          AND t.task_id = ${input.taskId}::uuid
        LIMIT 1
      `);
      const task = taskResult.rows[0] as any;
      if (!task || task.storage_key !== input.storageKey) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "SMART_CAPTURE_STORAGE_KEY_MISMATCH",
        });
      }

      const verified = await verifyStoredObject({
        key: input.storageKey,
        expectedContentType: task.content_type,
        expectedSize: Number(task.declared_size_bytes),
        sizeToleranceBytes: 1024,
      });
      const buffer = await getStoredObjectBuffer(input.storageKey);
      const contentHash = crypto
        .createHash("sha256")
        .update(buffer)
        .digest("hex");

      const duplicate = await db.execute(sql`
        SELECT source
        FROM (
          SELECT 'baseline'::text AS source
          FROM smart_capture_items
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
            AND content_sha256 = ${contentHash}
          UNION ALL
          SELECT 'spatial'::text AS source
          FROM smart_capture_spatial_tasks
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
            AND content_sha256 = ${contentHash}
            AND task_id <> ${input.taskId}::uuid
        ) d
        LIMIT 1
      `);
      if (duplicate.rows[0]) {
        await db.execute(sql`
          UPDATE smart_capture_spatial_tasks
          SET status = 'PENDING', quality_status = 'REJECTED',
              quality_score = 0, quality_reason = 'الصورة مكررة من لقطة أخرى',
              content_sha256 = ${contentHash}, updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId} AND task_id = ${input.taskId}::uuid
        `);
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_DUPLICATE_SPATIAL_IMAGE",
        });
      }

      const qualityResult = await runVisionAnalysis({
        tenantId: ctx.tenantId,
        userId: String(ctx.user.id),
        externalProcessingApproved: input.externalProcessingApproved,
        images: [
          {
            label: String(task.label_ar),
            mimeType: task.content_type as
              "image/jpeg" | "image/png" | "image/webp",
            base64: buffer.toString("base64"),
          },
        ],
        prompt: `
أنت بوابة جودة تصوير HRB Smart Spatial Capture.
المنطقة: ${task.zone_name_ar}
المهمة: ${task.label_ar}
التعليمات: ${task.instruction_ar}

احكم فقط هل الصورة صالحة فعلاً لهذه المهمة. ارفض الصورة إذا كانت مظلمة جداً أو ضبابية أو لا تُظهر النطاق المطلوب أو عبارة عن لقطة قريبة لا توثق المساحة المطلوبة.
لا تتعرف على هوية الأشخاص ولا تستنتج صفاتهم.
أعد JSON فقط:
{
  "accepted": true,
  "quality_score": 0.0,
  "reason_ar": "سبب مختصر",
  "visible_scope_ar": "ما الذي تغطيه الصورة فعلياً"
}
        `.trim(),
      });
      const quality = parseJsonObject(qualityResult.text);
      const score = Math.max(
        0,
        Math.min(1, Number(quality.quality_score ?? 0))
      );
      const accepted = quality.accepted === true && score >= 0.6;
      const reason = String(
        quality.reason_ar ??
          (accepted ? "مقبولة" : "الصورة لا تحقق متطلبات المهمة")
      ).slice(0, 1000);

      await db.execute(sql`
        UPDATE smart_capture_spatial_tasks
        SET
          status = ${accepted ? "CAPTURED" : "PENDING"},
          stored_size_bytes = ${verified.size ?? task.declared_size_bytes},
          content_sha256 = ${contentHash},
          quality_status = ${accepted ? "ACCEPTED" : "REJECTED"},
          quality_score = ${score},
          quality_reason = ${reason},
          captured_at = ${accepted ? new Date() : null},
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND task_id = ${input.taskId}::uuid
      `);

      const zoneProgress = await db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE required = true)::int AS required_count,
          COUNT(*) FILTER (
            WHERE required = true AND status = 'CAPTURED' AND quality_status = 'ACCEPTED'
          )::int AS captured_count
        FROM smart_capture_spatial_tasks
        WHERE tenant_id = ${ctx.tenantId}
          AND zone_id = ${input.zoneId}::uuid
      `);
      const zp = zoneProgress.rows[0] as any;
      const pct =
        Number(zp?.required_count ?? 0) > 0
          ? Math.round(
              (Number(zp.captured_count) / Number(zp.required_count)) * 10000
            ) / 100
          : 0;
      await db.execute(sql`
        UPDATE smart_capture_zones
        SET coverage_percent = ${pct},
            audit_status = CASE WHEN audit_status = 'PASS' THEN 'NOT_RUN' ELSE audit_status END,
            updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND zone_id = ${input.zoneId}::uuid
      `);
      const readiness = await refreshReadiness(ctx.tenantId, input.sessionId);
      return {
        verified: true,
        accepted,
        qualityScore: score,
        qualityReason: reason,
        visibleScope: String(quality.visible_scope_ar ?? ""),
        zoneCoveragePercent: pct,
        ...readiness,
      };
    }),

  get: admittedTenantProcedure
    .input(z.object({ sessionId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const sessionResult = await db.execute(sql`
        SELECT
          session_id, title, target_type, status, discovery_status,
          structure_confirmed, declared_floor_count, declared_zone_count,
          structure_percent, spatial_coverage_percent, measurement_percent,
          gap_audit_percent, readiness_percent, discovery_report, final_report, analyzed_at
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        LIMIT 1
      `);
      const session = sessionResult.rows[0] as any;
      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_SESSION_NOT_FOUND",
        });
      }
      const zonesResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        ORDER BY floor_no ASC, created_at ASC
      `);
      const tasksResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_spatial_tasks
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        ORDER BY created_at ASC
      `);
      const findingsResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_camera_findings
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        ORDER BY risk_level DESC, created_at ASC
      `);
      return {
        session: {
          sessionId: session.session_id,
          title: session.title,
          targetType: session.target_type,
          status: session.status,
          discoveryStatus: session.discovery_status,
          structureConfirmed: Boolean(session.structure_confirmed),
          declaredFloorCount: Number(session.declared_floor_count ?? 0),
          declaredZoneCount: Number(session.declared_zone_count ?? 0),
          structurePercent: Number(session.structure_percent ?? 0),
          coveragePercent: Number(session.spatial_coverage_percent ?? 0),
          measurementPercent: Number(session.measurement_percent ?? 0),
          auditPercent: Number(session.gap_audit_percent ?? 0),
          readinessPercent: Number(session.readiness_percent ?? 0),
          discoveryReport: session.discovery_report ?? null,
          finalReport: session.final_report ?? null,
          analyzedAt: session.analyzed_at,
        },
        zones: zonesResult.rows.map((z: any) => ({
          zoneId: z.zone_id,
          floorNo: Number(z.floor_no),
          zoneType: z.zone_type,
          nameAr: z.name_ar,
          indoor: Boolean(z.indoor),
          criticality: z.criticality,
          requiresDimensions: Boolean(z.requires_dimensions),
          lengthM: z.length_m == null ? null : Number(z.length_m),
          widthM: z.width_m == null ? null : Number(z.width_m),
          heightM: z.height_m == null ? null : Number(z.height_m),
          areaM2: z.area_m2 == null ? null : Number(z.area_m2),
          measurementSource: z.measurement_source,
          measurementConfirmed: Boolean(z.measurement_confirmed),
          measurementCalibration:
            z.audit_report?.measurementCalibration ?? null,
          userConfirmed: Boolean(z.user_confirmed),
          coveragePercent: Number(z.coverage_percent ?? 0),
          auditStatus: z.audit_status,
          auditRound: Number(z.audit_round ?? 0),
          auditReport: z.audit_report ?? null,
          aiReport: z.ai_report ?? null,
        })),
        tasks: tasksResult.rows.map((t: any) => ({
          taskId: t.task_id,
          zoneId: t.zone_id,
          taskKey: t.task_key,
          category: t.category,
          labelAr: t.label_ar,
          instructionAr: t.instruction_ar,
          required: Boolean(t.required),
          status: t.status,
          qualityStatus: t.quality_status,
          qualityScore:
            t.quality_score == null ? null : Number(t.quality_score),
          qualityReason: t.quality_reason,
          capturedAt: t.captured_at,
        })),
        cameraFindings: findingsResult.rows.map((f: any) => ({
          findingId: f.finding_id,
          zoneId: f.zone_id,
          findingType: f.finding_type,
          labelAr: f.label_ar,
          riskLevel: f.risk_level,
          confidence: Number(f.confidence ?? 0),
          detail: f.detail,
        })),
      };
    }),

  auditZone: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        zoneId: z.string().uuid(),
        externalProcessingApproved: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertUserConsent(
        ctx.tenantId,
        Number(ctx.user.id),
        "ai_external_processing"
      );
      const zoneResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND zone_id = ${input.zoneId}::uuid
        LIMIT 1
      `);
      const zone = zoneResult.rows[0] as any;
      if (!zone) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_ZONE_NOT_FOUND",
        });
      }

      const taskState = await db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE required = true)::int AS required_count,
          COUNT(*) FILTER (
            WHERE required = true AND status = 'CAPTURED' AND quality_status = 'ACCEPTED'
          )::int AS completed_count
        FROM smart_capture_spatial_tasks
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND zone_id = ${input.zoneId}::uuid
      `);
      const ts = taskState.rows[0] as any;
      if (
        Number(ts?.required_count ?? 0) === 0 ||
        Number(ts?.completed_count ?? 0) < Number(ts?.required_count ?? 0)
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_ZONE_TASKS_INCOMPLETE",
        });
      }
      if (zone.requires_dimensions && !zone.measurement_confirmed) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_ZONE_MEASUREMENTS_REQUIRED",
        });
      }
      if (Number(zone.audit_round ?? 0) >= 5 && zone.audit_status !== "PASS") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_ZONE_AUDIT_MAX_ROUNDS_REVIEW_REQUIRED",
        });
      }

      const images = await zoneImages(
        ctx.tenantId,
        input.sessionId,
        input.zoneId
      );
      if (!images.length) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_ZONE_NO_ACCEPTED_IMAGES",
        });
      }

      const result = await runVisionAnalysis({
        tenantId: ctx.tenantId,
        userId: String(ctx.user.id),
        externalProcessingApproved: input.externalProcessingApproved,
        images,
        prompt: `
أنت محرك Gap Audit في HRB Smart Spatial Capture.
المنطقة: ${zone.name_ar}
النوع: ${zone.zone_type}
الدور: ${zone.floor_no}
داخلي: ${zone.indoor ? "نعم" : "لا"}
المقاسات المؤكدة: طول ${zone.length_m ?? "غير مطلوب"} م، عرض ${zone.width_m ?? "غير مطلوب"} م، ارتفاع ${zone.height_m ?? "غير مطلوب"} م، مساحة ${zone.area_m2 ?? "غير متوفر"} م2.

هدفك ليس كتابة تقرير نهائي؛ هدفك تقرير هل أدلة التصوير تكفي فعلاً لفهم كامل المنطقة.
افحص: الحدود/الجدران، المداخل والمخارج، السقف والأرضية للداخل، الممرات، الأصول والمخزون إن وجد، نقاط السلامة، والكاميرات ومناطق التغطية.
إذا كانت المنطقة كبيرة أو بها أكثر من كاميرا أو جزء غير ظاهر، اطلب لقطات متابعة محددة. لا تعتبر المنطقة مكتملة لمجرد وجود صور كثيرة.
لا تتعرف على هوية الأشخاص ولا تستنتج صفاتهم.

أعد JSON فقط:
{
  "complete": false,
  "coverage_score": 0.0,
  "summary_ar": "",
  "missing_evidence": [
    {
      "category": "OVERVIEW|BOUNDARY|CEILING|FLOOR|ACCESS|CAMERA|ASSET|INVENTORY|SAFETY|UTILITY|PROCESS|IRRIGATION",
      "label_ar": "اسم اللقطة المطلوبة",
      "instruction_ar": "تعليمات تصوير دقيقة",
      "reason_ar": "لماذا هي مطلوبة",
      "priority": "LOW|MEDIUM|HIGH|CRITICAL"
    }
  ],
  "camera_observations_ar": ["ملاحظات أولية دون قرار نهائي"],
  "confidence": 0.0
}
        `.trim(),
      });
      const auditReport = parseJsonObject(result.text);
      const missing = asArray(auditReport.missing_evidence).slice(0, 12);
      const complete = auditReport.complete === true && missing.length === 0;
      const nextRound = Math.min(5, Number(zone.audit_round ?? 0) + 1);
      const allowedCategories = new Set([
        "OVERVIEW",
        "BOUNDARY",
        "CEILING",
        "FLOOR",
        "ACCESS",
        "CAMERA",
        "ASSET",
        "INVENTORY",
        "SAFETY",
        "UTILITY",
        "PROCESS",
        "IRRIGATION",
      ]);

      await db.transaction(async tx => {
        if (!complete) {
          for (let i = 0; i < missing.length; i += 1) {
            const m = missing[i] ?? {};
            const rawCategory = String(m.category ?? "OVERVIEW").toUpperCase();
            const category = allowedCategories.has(rawCategory)
              ? rawCategory
              : "OVERVIEW";
            const label = String(m.label_ar ?? `لقطة متابعة ${i + 1}`).slice(
              0,
              220
            );
            const instruction = String(
              m.instruction_ar ?? "صوّر الجزء الناقص بوضوح ومن زاوية واسعة."
            ).slice(0, 800);
            const key = `audit_${nextRound}_${i + 1}_${crypto.randomUUID().slice(0, 8)}`;
            await tx.execute(sql`
              INSERT INTO smart_capture_spatial_tasks (
                task_id, tenant_id, session_id, zone_id, task_key, category,
                label_ar, instruction_ar, required
              ) VALUES (
                ${crypto.randomUUID()}::uuid, ${ctx.tenantId}, ${input.sessionId}::uuid,
                ${input.zoneId}::uuid, ${key}, ${category},
                ${label}, ${instruction}, true
              )
            `);
          }
        }
        await tx.execute(sql`
          UPDATE smart_capture_zones
          SET
            audit_status = ${complete ? "PASS" : "NEEDS_MORE"},
            audit_round = ${nextRound},
            audit_report = COALESCE(audit_report, '{}'::jsonb)
              || ${JSON.stringify({
                ...auditReport,
                _hrb: {
                  model: result.model,
                  correlationId: result.correlationId,
                  latencyMs: result.latencyMs,
                },
              })}::jsonb,
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND zone_id = ${input.zoneId}::uuid
        `);
      });

      const readiness = await refreshReadiness(ctx.tenantId, input.sessionId);
      return {
        success: true,
        complete,
        auditRound: nextRound,
        followUpTasksAdded: complete ? 0 : missing.length,
        summaryAr: String(auditReport.summary_ar ?? ""),
        coverageScore: Math.max(
          0,
          Math.min(1, Number(auditReport.coverage_score ?? 0))
        ),
        ...readiness,
      };
    }),

  finalize: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        externalProcessingApproved: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertUserConsent(
        ctx.tenantId,
        Number(ctx.user.id),
        "ai_external_processing"
      );
      const readiness = await refreshReadiness(ctx.tenantId, input.sessionId);
      if (readiness.readinessPercent < 100) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_SPATIAL_NOT_100_PERCENT",
        });
      }
      const claim = await db.execute(sql`
        UPDATE smart_capture_sessions
        SET status = 'ANALYZING', updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND status NOT IN ('ANALYZING', 'COMPLETED')
          AND final_report IS NULL
        RETURNING session_id
      `);
      if (!claim.rows[0]) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_ANALYSIS_ALREADY_STARTED_OR_COMPLETED",
        });
      }
      const zonesResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_zones
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        ORDER BY floor_no ASC, created_at ASC
      `);
      const zones = zonesResult.rows as any[];
      const zoneReports: Array<Record<string, any>> = [];

      await db.execute(sql`
        DELETE FROM smart_capture_camera_findings
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);
      try {
        for (const zone of zones) {
          const images = await zoneImages(
            ctx.tenantId,
            input.sessionId,
            zone.zone_id
          );
          const result = await runVisionAnalysis({
            tenantId: ctx.tenantId,
            userId: String(ctx.user.id),
            externalProcessingApproved: input.externalProcessingApproved,
            images,
            prompt: `
أنت محرك تحليل منطقة داخل HRB Smart Spatial Capture.
المنطقة: ${zone.name_ar}
النوع: ${zone.zone_type}
الدور: ${zone.floor_no}
المقاسات المؤكدة: طول ${zone.length_m ?? "غير مطلوب"} م، عرض ${zone.width_m ?? "غير مطلوب"} م، ارتفاع ${zone.height_m ?? "غير مطلوب"} م، مساحة ${zone.area_m2 ?? "غير متوفر"} م2.

اعتمد فقط على الصور والمقاسات المسجلة. لا تستنتج هوية الأشخاص ولا تتهم أي شخص بالسرقة أو السلوك الإجرامي.
يمكنك رصد مخاطر فقد/سرقة كفجوات تشغيلية مثل زاوية عمياء أو مدخل غير مغطى، وليس كوقائع جنائية.
تقدير العمالة هو عدد أشخاص ظاهرين في اللقطات وليس عدداً فريداً مؤكداً.
تقدير البضاعة يجب أن يحمل درجة ثقة وأن يوضح أن الكمية المرئية ليست جرداً محاسبياً ما لم تظهر وحدات قابلة للعد.

أعد JSON فقط:
{
  "summary_ar": "",
  "cameras_visible": [
    {
      "location_hint_ar": "",
      "direction_estimate_ar": "",
      "coverage_assessment_ar": "",
      "confidence": 0.0
    }
  ],
  "blind_spots": [
    {
      "area_ar": "",
      "reason_ar": "",
      "risk_level": "LOW|MEDIUM|HIGH|CRITICAL",
      "recommended_camera_ar": "",
      "confidence": 0.0
    }
  ],
  "recommended_camera_count": 0,
  "assets": [
    {"name_ar":"","quantity_visible":0,"condition_ar":"","confidence":0.0}
  ],
  "inventory_estimates": [
    {"category_ar":"","quantity_estimate":0,"unit_ar":"","confidence":0.0,"note_ar":""}
  ],
  "visible_people_estimate": {
    "min": 0,
    "max": 0,
    "confidence": 0.0,
    "note_ar": "لقطة زمنية وليست هوية أو تعداداً فريداً"
  },
  "loss_prevention_risks": [
    {"area_ar":"","indicator_ar":"","risk_level":"LOW|MEDIUM|HIGH|CRITICAL","confidence":0.0}
  ],
  "safety_findings": [
    {"finding_ar":"","risk_level":"LOW|MEDIUM|HIGH|CRITICAL","confidence":0.0}
  ],
  "management_actions": [
    {"action_ar":"","priority":"LOW|MEDIUM|HIGH|CRITICAL"}
  ],
  "confidence": 0.0
}
            `.trim(),
          });
          const report = parseJsonObject(result.text);
          const withZone = {
            zoneId: zone.zone_id,
            zoneNameAr: zone.name_ar,
            floorNo: Number(zone.floor_no),
            areaM2: zone.area_m2 == null ? null : Number(zone.area_m2),
            ...report,
            _hrb: {
              model: result.model,
              correlationId: result.correlationId,
              latencyMs: result.latencyMs,
            },
          };
          zoneReports.push(withZone);
          await db.execute(sql`
            UPDATE smart_capture_zones
            SET ai_report = ${JSON.stringify(withZone)}::jsonb, updated_at = NOW()
            WHERE tenant_id = ${ctx.tenantId}
              AND zone_id = ${zone.zone_id}::uuid
          `);

          for (const camera of asArray(report.cameras_visible)) {
            await db.execute(sql`
              INSERT INTO smart_capture_camera_findings (
                finding_id, tenant_id, session_id, zone_id, finding_type,
                label_ar, risk_level, confidence, detail
              ) VALUES (
                ${crypto.randomUUID()}::uuid, ${ctx.tenantId}, ${input.sessionId}::uuid,
                ${zone.zone_id}::uuid, 'VISIBLE_CAMERA',
                ${String(camera.location_hint_ar ?? "كاميرا ظاهرة")},
                'LOW', ${Math.max(0, Math.min(1, Number(camera.confidence ?? 0)))},
                ${JSON.stringify(camera)}::jsonb
              )
            `);
          }
          for (const blind of asArray(report.blind_spots)) {
            const level = ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(
              blind?.risk_level
            )
              ? blind.risk_level
              : "MEDIUM";
            await db.execute(sql`
              INSERT INTO smart_capture_camera_findings (
                finding_id, tenant_id, session_id, zone_id, finding_type,
                label_ar, risk_level, confidence, detail
              ) VALUES (
                ${crypto.randomUUID()}::uuid, ${ctx.tenantId}, ${input.sessionId}::uuid,
                ${zone.zone_id}::uuid, 'BLIND_SPOT',
                ${String(blind.area_ar ?? "منطقة تغطية ناقصة")},
                ${level}, ${Math.max(0, Math.min(1, Number(blind.confidence ?? 0)))},
                ${JSON.stringify(blind)}::jsonb
              )
            `);
          }
        }

        const cameraVisible = zoneReports.reduce(
          (sum, r) => sum + asArray(r.cameras_visible).length,
          0
        );
        const blindSpots = zoneReports.flatMap(r =>
          asArray(r.blind_spots).map(x => ({ zone: r.zoneNameAr, ...x }))
        );
        const recCameraRaw = zoneReports.reduce(
          (sum, r) =>
            sum + Math.max(0, Number(r.recommended_camera_count ?? 0)),
          0
        );
        const assets = zoneReports.flatMap(r =>
          asArray(r.assets).map(x => ({ zone: r.zoneNameAr, ...x }))
        );
        const inventory = zoneReports.flatMap(r =>
          asArray(r.inventory_estimates).map(x => ({
            zone: r.zoneNameAr,
            ...x,
          }))
        );
        const peopleByZone = zoneReports.map(r => ({
          zone: r.zoneNameAr,
          ...(r.visible_people_estimate ?? {}),
        }));
        const lossRisks = zoneReports.flatMap(r =>
          asArray(r.loss_prevention_risks).map(x => ({
            zone: r.zoneNameAr,
            ...x,
          }))
        );
        const safety = zoneReports.flatMap(r =>
          asArray(r.safety_findings).map(x => ({ zone: r.zoneNameAr, ...x }))
        );
        const actions = zoneReports.flatMap(r =>
          asArray(r.management_actions).map(x => ({ zone: r.zoneNameAr, ...x }))
        );

        const overallConfidence =
          zoneReports.length > 0
            ? Math.max(
                0,
                Math.min(
                  1,
                  zoneReports.reduce(
                    (sum, r) => sum + Number(r.confidence ?? 0),
                    0
                  ) / zoneReports.length
                )
              )
            : 0;

        const deterministic = {
          report_type: "HRB_SMART_SPATIAL_SITE_REPORT",
          analysis_confidence_estimate: overallConfidence,
          generated_at: new Date().toISOString(),
          documentation_completeness_percent: 100,
          zone_count: zones.length,
          total_measured_area_m2:
            Math.round(
              zones.reduce((sum, z) => sum + Number(z.area_m2 ?? 0), 0) * 1000
            ) / 1000,
          camera_summary: {
            visible_camera_observations: cameraVisible,
            blind_spot_count: blindSpots.length,
            recommended_camera_count_estimate: recCameraRaw,
            note_ar:
              "التغطية تقدير بصري من الجولة. التحقق الهندسي النهائي لمجال الرؤية يتطلب مواصفات العدسة/الاتجاه أو لقطة فعلية من كل كاميرا.",
          },
          blind_spots: blindSpots,
          assets,
          inventory_estimates: inventory,
          visible_people_estimates_by_zone: peopleByZone,
          people_note_ar:
            "الأرقام تقدير للأشخاص الظاهرين في اللقطات وليست تعرّفاً على الهوية ولا تعداداً فريداً للعمال.",
          loss_prevention_risks: lossRisks,
          loss_prevention_note_ar:
            "هذه مؤشرات مخاطر تشغيلية وليست استنتاجاً بوقوع سرقة أو اتهاماً لأي شخص.",
          safety_findings: safety,
          management_actions: actions,
          zone_reports: zoneReports,
        };

        let executive: Record<string, any> = deterministic;
        try {
          const synthesis = await hrbChatCompletion({
            tenant_id: ctx.tenantId,
            user_id: String(ctx.user.id),
            agent_id: "hrb-smart-spatial-synthesis",
            request_kind: "smart_capture_spatial_synthesis",
            external_processing_approved: true,
            max_tokens: 2500,
            messages: [
              {
                role: "system",
                content:
                  "أنت محلل تشغيل HRB. أعد JSON فقط. لا تتهم أشخاصاً ولا تستنتج هوية. حافظ على درجات الثقة والفروق بين الرصد والتقدير.",
              },
              {
                role: "user",
                content:
                  "لخّص التقرير التالي في قرارات تنفيذية دون تغيير الحقائق أو اختراع أرقام. أعد مفاتيح: executive_summary_ar, camera_priorities, operational_priorities, safety_priorities, management_priorities.\n" +
                  JSON.stringify(deterministic),
              },
            ],
          });
          const synth = parseJsonObject(
            synthesis.choices[0]?.message?.content ?? "{}"
          );
          executive = { ...deterministic, executive: synth };
        } catch {
          // Deterministic report remains authoritative if synthesis is unavailable.
        }

        await db.execute(sql`
          UPDATE smart_capture_sessions
          SET
            final_report = ${JSON.stringify(executive)}::jsonb,
            analysis = ${JSON.stringify(executive)}::jsonb,
            analysis_summary = ${"اكتمل المسح المكاني والتحليل التشغيلي للموقع."},
            analysis_confidence = ${overallConfidence},
            status = 'COMPLETED',
            analyzed_at = NOW(),
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);

        return { success: true, report: executive };
      } catch (error) {
        await db.execute(sql`
          UPDATE smart_capture_sessions
          SET status = 'ANALYSIS_FAILED', updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);
        console.error(
          "[HRB Smart Spatial Capture] finalize failed:",
          error instanceof Error ? error.message : "UNKNOWN_ERROR"
        );
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "SMART_CAPTURE_SPATIAL_ANALYSIS_FAILED",
        });
      }
    }),
});


