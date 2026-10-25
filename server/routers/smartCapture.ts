import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  admittedTenantProcedure,
  platformOwnerProcedure,
  router,
  tenantProcedure,
} from "../_core/trpc";
import { getDb } from "../db";
import {
  createPresignedUpload,
  getStoredObjectBuffer,
  verifyStoredObject,
} from "../storage";
import { hrbVisionAnalysis } from "../_core/visionProvider";
import { assertUserConsent } from "../_core/legalDataAdmission";
import { isTenantAdminRole } from "../auth/tenantAdminRole";
import {
  consumeSmartCaptureInvite,
  hashSmartCaptureInviteToken,
  lockActiveSmartCaptureInviteIssuer,
} from "../smartCaptureInviteStore";

const TARGET_TYPES = [
  "factory",
  "warehouse",
  "store",
  "office",
  "farm",
  "site",
  "home",
  "construction",
  "facility",
  "other",
] as const;

type TargetType = (typeof TARGET_TYPES)[number];

type CaptureSlot = {
  key: string;
  labelAr: string;
  instructionAr: string;
  required: boolean;
};

const SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function planFor(targetType: TargetType): CaptureSlot[] {
  const common: CaptureSlot[] = [
    {
      key: "entrance_exterior",
      labelAr: "المدخل والواجهة الخارجية",
      instructionAr:
        "قف خارج الموقع وصوّر المدخل والواجهة كاملة بصورة أفقية واضحة.",
      required: true,
    },
    {
      key: "main_overview",
      labelAr: "لقطة عامة للموقع",
      instructionAr:
        "قف في نقطة مرتفعة أو أوسع نقطة ممكنة وصوّر المشهد العام بالكامل.",
      required: true,
    },
  ];

  if (targetType === "factory") {
    return [
      ...common,
      {
        key: "production_area",
        labelAr: "منطقة وخط الإنتاج",
        instructionAr:
          "صوّر خط الإنتاج من زاوية تُظهر تسلسل المعدات ومسار العمل.",
        required: true,
      },
      {
        key: "critical_machinery",
        labelAr: "المعدات الرئيسية",
        instructionAr:
          "صوّر الآلات والمعدات الأساسية ولوحاتها التشغيلية دون تصوير أشخاص عن قرب.",
        required: true,
      },
      {
        key: "raw_materials",
        labelAr: "المواد الخام",
        instructionAr:
          "صوّر منطقة تخزين المواد الخام والأرفف أو الحاويات بوضوح.",
        required: true,
      },
      {
        key: "finished_goods",
        labelAr: "المنتج النهائي والتخزين",
        instructionAr: "صوّر المخزون النهائي ومنطقة التعبئة أو التجهيز للشحن.",
        required: true,
      },
      {
        key: "safety_utilities",
        labelAr: "السلامة والكهرباء والخدمات",
        instructionAr:
          "صوّر مخارج الطوارئ وطفايات الحريق ولوحات الكهرباء والخدمات الرئيسية.",
        required: true,
      },
      {
        key: "cameras_network",
        labelAr: "الكاميرات والشبكة",
        instructionAr:
          "صوّر توزيع كاميرات المراقبة والمسجل والراوتر أو خزانة الشبكة إن وجدت.",
        required: true,
      },
    ];
  }

  if (targetType === "warehouse") {
    return [
      ...common,
      {
        key: "aisles",
        labelAr: "الممرات والأرفف",
        instructionAr: "صوّر الممرات الرئيسية والأرفف من زاوية واسعة.",
        required: true,
      },
      {
        key: "receiving",
        labelAr: "منطقة الاستلام",
        instructionAr: "صوّر بوابة ومنطقة استلام البضائع ومسار دخولها.",
        required: true,
      },
      {
        key: "dispatch",
        labelAr: "منطقة التجهيز والشحن",
        instructionAr: "صوّر منطقة التجهيز والتسليم أو التحميل.",
        required: true,
      },
      {
        key: "inventory",
        labelAr: "المخزون",
        instructionAr: "صوّر نموذجًا واضحًا من المخزون وترتيب مواقع التخزين.",
        required: true,
      },
      {
        key: "safety_utilities",
        labelAr: "السلامة والخدمات",
        instructionAr: "صوّر مخارج الطوارئ والطفايات والكهرباء والخدمات.",
        required: true,
      },
      {
        key: "cameras_network",
        labelAr: "الكاميرات والشبكة",
        instructionAr: "صوّر كاميرات المراقبة والمسجل ومعدات الشبكة.",
        required: true,
      },
    ];
  }

  if (targetType === "farm") {
    return [
      ...common,
      {
        key: "field_overview",
        labelAr: "نظرة عامة للحقل",
        instructionAr:
          "صوّر المساحة الزراعية كاملة قدر الإمكان ومن زاوية واسعة.",
        required: true,
      },
      {
        key: "crop_closeup",
        labelAr: "حالة المحصول",
        instructionAr: "التقط صورة قريبة واضحة للنباتات والتربة.",
        required: true,
      },
      {
        key: "irrigation",
        labelAr: "نظام الري",
        instructionAr: "صوّر المحور أو المضخة أو خطوط الري ومصدر المياه.",
        required: true,
      },
      {
        key: "equipment",
        labelAr: "المعدات",
        instructionAr: "صوّر المعدات والآليات المستخدمة في الموقع.",
        required: true,
      },
      {
        key: "storage",
        labelAr: "المستودع والمدخلات",
        instructionAr: "صوّر الأسمدة أو المستلزمات أو مناطق التخزين إن وجدت.",
        required: true,
      },
      {
        key: "utilities",
        labelAr: "الكهرباء والخدمات",
        instructionAr: "صوّر الكهرباء والمولدات والخدمات الأساسية.",
        required: true,
      },
    ];
  }

  return [
    ...common,
    {
      key: "left_view",
      labelAr: "الجهة اليسرى",
      instructionAr: "صوّر الجهة اليسرى للموقع كاملة من زاوية واسعة.",
      required: true,
    },
    {
      key: "right_view",
      labelAr: "الجهة اليمنى",
      instructionAr: "صوّر الجهة اليمنى للموقع كاملة من زاوية واسعة.",
      required: true,
    },
    {
      key: "critical_assets",
      labelAr: "الأصول والمعدات",
      instructionAr: "صوّر أهم المعدات أو الأصول التشغيلية في الموقع.",
      required: true,
    },
    {
      key: "storage",
      labelAr: "التخزين والمخزون",
      instructionAr: "صوّر مناطق التخزين والمخزون الرئيسية.",
      required: true,
    },
    {
      key: "safety_utilities",
      labelAr: "السلامة والخدمات",
      instructionAr: "صوّر مخارج الطوارئ والكهرباء ومعدات السلامة.",
      required: true,
    },
    {
      key: "cameras_network",
      labelAr: "الكاميرات والشبكة",
      instructionAr: "صوّر كاميرات المراقبة ومعدات الشبكة والمسجل إن وجدت.",
      required: true,
    },
  ];
}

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

function parseAnalysis(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      // Preserve raw analysis below.
    }
  }

  return {
    summary_ar: cleaned,
    structured_parse_failed: true,
  };
}

function confidenceFrom(analysis: Record<string, unknown>): number | null {
  const raw = Number(analysis.confidence);

  if (!Number.isFinite(raw)) return null;

  return Math.min(1, Math.max(0, raw));
}

function requireSmartCaptureInviteIssuer(ctx: {
  user: { id: number; role?: string; tenantRole?: string | null } | null | undefined;
}) {
  if (
    !ctx.user ||
    ctx.user.role !== "admin" ||
    !isTenantAdminRole(ctx.user.tenantRole)
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "SMART_CAPTURE_INVITE_ADMIN_REQUIRED",
    });
  }
  return ctx.user;
}

export const smartCaptureRouter = router({
  readiness: tenantProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const provider = await db.execute(sql`
      SELECT id
      FROM ai_providers
      WHERE tenant_id = ${ctx.tenantId}
        AND provider_type = 'openai'
        AND is_active = true
        AND api_key_encrypted IS NOT NULL
      ORDER BY is_default DESC, id ASC
      LIMIT 1
    `);
    const storageKeys = [
      "HRB_S3_ENDPOINT",
      "HRB_S3_BUCKET",
      "HRB_S3_REGION",
      "HRB_S3_ACCESS_KEY_ID",
      "HRB_S3_SECRET_ACCESS_KEY",
    ] as const;
    const missingStorage = storageKeys.filter(
      key => !String(process.env[key] ?? "").trim()
    );
    const externalProcessingEnabled =
      process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true";
    const visionProviderConfigured = provider.rows.length > 0;
    return {
      storageConfigured: missingStorage.length === 0,
      missingStorage,
      externalProcessingEnabled,
      visionProviderConfigured,
      readyForCapture:
        missingStorage.length === 0 &&
        externalProcessingEnabled &&
        visionProviderConfigured,
    };
  }),

  platformReadiness: platformOwnerProcedure.query(async () => {
    const db = await requireDb();
    const storageKeys = [
      "HRB_S3_ENDPOINT",
      "HRB_S3_BUCKET",
      "HRB_S3_REGION",
      "HRB_S3_ACCESS_KEY_ID",
      "HRB_S3_SECRET_ACCESS_KEY",
    ] as const;
    const missingStorage = storageKeys.filter(
      key => !String(process.env[key] ?? "").trim(),
    );
    const externalProcessingEnabled =
      process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true";

    const summary = await db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM tenants WHERE is_active = true) AS active_tenants,
        (
          SELECT COUNT(DISTINCT tenant_id)::int
          FROM ai_providers
          WHERE provider_type = 'openai'
            AND is_active = true
            AND api_key_encrypted IS NOT NULL
        ) AS tenants_with_vision_provider,
        (SELECT COUNT(*)::int FROM smart_capture_sessions) AS total_sessions,
        (
          SELECT COUNT(*)::int
          FROM smart_capture_sessions
          WHERE status = 'COMPLETED'
        ) AS completed_sessions,
        (
          SELECT COUNT(*)::int
          FROM smart_capture_sessions
          WHERE status = 'ANALYSIS_FAILED'
        ) AS failed_sessions,
        (SELECT MAX(updated_at) FROM smart_capture_sessions) AS last_session_at
    `);
    const row = summary.rows[0] as Record<string, any> | undefined;
    const activeTenants = Number(row?.active_tenants ?? 0);
    const tenantsWithVisionProvider = Number(row?.tenants_with_vision_provider ?? 0);
    const storageConfigured = missingStorage.length === 0;

    return {
      coreFeatureEnabled: true,
      storageConfigured,
      missingStorage,
      externalProcessingEnabled,
      activeTenants,
      tenantsWithVisionProvider,
      providerCoveragePercent:
        activeTenants > 0
          ? Math.round((tenantsWithVisionProvider / activeTenants) * 10000) / 100
          : 0,
      totalSessions: Number(row?.total_sessions ?? 0),
      completedSessions: Number(row?.completed_sessions ?? 0),
      failedSessions: Number(row?.failed_sessions ?? 0),
      lastSessionAt: row?.last_session_at ?? null,
      platformCaptureReady: storageConfigured && externalProcessingEnabled,
    };
  }),

  latest: admittedTenantProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT session_id, title, target_type, status, completion_percent,
             readiness_percent, created_at, updated_at
      FROM smart_capture_sessions
      WHERE tenant_id = ${ctx.tenantId}
      ORDER BY created_at DESC
      LIMIT 1
    `);
    const row = result.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      sessionId: String(row.session_id),
      title: String(row.title),
      targetType: String(row.target_type),
      status: String(row.status),
      completionPercent: Number(row.completion_percent ?? 0),
      readinessPercent: Number(row.readiness_percent ?? 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }),

  issueInvite: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        expiresInMinutes: z.number().int().min(5).max(60).default(15),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const actor = requireSmartCaptureInviteIssuer(ctx);
      const db = await requireDb();
      const inviteId = crypto.randomUUID();
      const token = crypto.randomBytes(32).toString("base64url");
      const tokenHash = hashSmartCaptureInviteToken(token);
      const inserted = await db.transaction(async tx => {
        if (
          !(await lockActiveSmartCaptureInviteIssuer(tx, {
            tenantId: ctx.tenantId,
            userId: actor.id,
          }))
        ) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "SMART_CAPTURE_INVITE_ADMIN_REQUIRED",
          });
        }
        const session = await tx.execute(sql`
          SELECT session_id
          FROM smart_capture_sessions
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
            AND status <> 'COMPLETED'
          FOR SHARE
        `);
        if (!session.rows[0]) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "SMART_CAPTURE_INVITE_SESSION_NOT_ACTIVE",
          });
        }
        const result = await tx.execute(sql`
          INSERT INTO smart_capture_invites (
            invite_id,
            tenant_id,
            session_id,
            token_hash,
            expires_at,
            issued_by_user_id
          )
          VALUES (
            ${inviteId}::uuid,
            ${ctx.tenantId},
            ${input.sessionId}::uuid,
            ${tokenHash},
            now() + (${input.expiresInMinutes} * interval '1 minute'),
            ${actor.id}
          )
          RETURNING expires_at
        `);
        return result.rows[0] as { expires_at: Date | string };
      });
      return {
        inviteId,
        oneTimeToken: token,
        qrPath: `/smart-capture#invite=${encodeURIComponent(token)}`,
        expiresAt: inserted.expires_at,
        expiresInMinutes: input.expiresInMinutes,
        singleUse: true as const,
      };
    }),

  redeemInvite: admittedTenantProcedure
    .input(
      z.object({
        token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const consumed = await consumeSmartCaptureInvite(await requireDb(), {
        tenantId: ctx.tenantId,
        userId: Number(ctx.user.id),
        token: input.token,
      });
      if (!consumed) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_INVITE_INVALID_EXPIRED_OR_USED",
        });
      }
      return {
        inviteId: consumed.inviteId,
        sessionId: consumed.sessionId,
        expiresAt: consumed.expiresAt,
        redeemedAt: consumed.redeemedAt,
      };
    }),

  revokeInvite: admittedTenantProcedure
    .input(z.object({ inviteId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireSmartCaptureInviteIssuer(ctx);
      const db = await requireDb();
      const changed = await db.transaction(async tx => {
        if (
          !(await lockActiveSmartCaptureInviteIssuer(tx, {
            tenantId: ctx.tenantId,
            userId: actor.id,
          }))
        ) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "SMART_CAPTURE_INVITE_ADMIN_REQUIRED",
          });
        }
        return tx.execute(sql`
          UPDATE smart_capture_invites
          SET revoked_at = now(),
              revoked_by_user_id = ${actor.id}
          WHERE tenant_id = ${ctx.tenantId}
            AND invite_id = ${input.inviteId}::uuid
            AND redeemed_at IS NULL
            AND revoked_at IS NULL
            AND expires_at > now()
          RETURNING invite_id
        `);
      });
      if (!changed.rows[0]) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_INVITE_NOT_ACTIVE",
        });
      }
      return { inviteId: input.inviteId, state: "REVOKED" as const };
    }),

  start: admittedTenantProcedure
    .input(
      z.object({
        title: z.string().trim().min(2).max(200),
        targetType: z.enum(TARGET_TYPES),
        siteRef: z.string().trim().max(160).optional(),
        siteId: z.number().int().positive().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const sessionId = crypto.randomUUID();
      const plan = planFor(input.targetType);
      const planJson = JSON.stringify(plan);

      await db.transaction(async tx => {
        if(input.siteId){
          const site=await tx.execute(sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.siteId} AND is_active=true FOR SHARE`);
          if(!site.rows.length) throw new TRPCError({code:"NOT_FOUND",message:"الموقع غير موجود"});
        }
        await tx.execute(sql`
          INSERT INTO smart_capture_sessions (
            session_id,
            tenant_id,
            site_ref,
            branch_id,
            title,
            target_type,
            status,
            capture_plan,
            required_count,
            completed_count,
            completion_percent,
            created_by_user_id
          )
          VALUES (
            ${sessionId}::uuid,
            ${ctx.tenantId},
            ${input.siteRef ?? null},
            ${input.siteId ?? null},
            ${input.title},
            ${input.targetType},
            'IN_PROGRESS',
            ${planJson}::jsonb,
            ${plan.filter(item => item.required).length},
            0,
            0,
            ${Number(ctx.user.id)}
          )
        `);

        for (let index = 0; index < plan.length; index += 1) {
          const slot = plan[index];

          await tx.execute(sql`
            INSERT INTO smart_capture_items (
              capture_id,
              tenant_id,
              session_id,
              slot_key,
              sequence_no,
              label_ar,
              instruction_ar,
              required
            )
            VALUES (
              ${crypto.randomUUID()}::uuid,
              ${ctx.tenantId},
              ${sessionId}::uuid,
              ${slot.key},
              ${index + 1},
              ${slot.labelAr},
              ${slot.instructionAr},
              ${slot.required}
            )
          `);
        }
      });

      return {
        sessionId,
        requiredCount: plan.filter(item => item.required).length,
        completionPercent: 0,
        plan,
      };
    }),

  get: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();

      const sessionResult = await db.execute(sql`
        SELECT *
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        LIMIT 1
      `);

      const session = sessionResult.rows[0] as Record<string, any> | undefined;

      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_SESSION_NOT_FOUND",
        });
      }

      const itemsResult = await db.execute(sql`
        SELECT
          capture_id,
          slot_key,
          sequence_no,
          label_ar,
          instruction_ar,
          required,
          status,
          content_type,
          stored_size_bytes,
          captured_at
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        ORDER BY sequence_no ASC
      `);

      return {
        session: {
          sessionId: session.session_id,
          title: session.title,
          targetType: session.target_type,
          siteRef: session.site_ref,
          status: session.status,
          requiredCount: Number(session.required_count),
          completedCount: Number(session.completed_count),
          completionPercent: Number(session.completion_percent),
          analysis: session.analysis ?? null,
          analysisSummary: session.analysis_summary ?? null,
          analysisConfidence:
            session.analysis_confidence == null
              ? null
              : Number(session.analysis_confidence),
          createdAt: session.created_at,
          analyzedAt: session.analyzed_at,
        },

        items: itemsResult.rows.map((row: any) => ({
          captureId: row.capture_id,
          slotKey: row.slot_key,
          sequence: Number(row.sequence_no),
          labelAr: row.label_ar,
          instructionAr: row.instruction_ar,
          required: Boolean(row.required),
          status: row.status,
          contentType: row.content_type,
          sizeBytes:
            row.stored_size_bytes == null
              ? null
              : Number(row.stored_size_bytes),
          capturedAt: row.captured_at,
        })),
      };
    }),

  presign: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        slotKey: z.string().min(1).max(64),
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

      const check = await db.execute(sql`
        SELECT capture_id
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND slot_key = ${input.slotKey}
        LIMIT 1
      `);

      if (!check.rows[0]) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_SLOT_NOT_FOUND",
        });
      }

      const extension =
        input.contentType === "image/png"
          ? "png"
          : input.contentType === "image/webp"
            ? "webp"
            : "jpg";

      const result = await createPresignedUpload({
        key:
          `tenants/${ctx.tenantId}/smart-capture/` +
          `${input.sessionId}/${input.slotKey}.${extension}`,
        contentType: input.contentType,
      });

      await db.execute(sql`
        UPDATE smart_capture_items
        SET
          status = 'UPLOAD_PENDING',
          content_type = ${input.contentType},
          declared_size_bytes = ${input.contentLength},
          storage_key = ${result.key},
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND slot_key = ${input.slotKey}
      `);

      return {
        uploadUrl: result.uploadUrl,
        storageKey: result.key,
        requiredHeaders: result.requiredHeaders,
        expiresInSeconds: result.expiresInSeconds,
      };
    }),

  confirm: admittedTenantProcedure
    .input(
      z.object({
        sessionId: z.string().uuid(),
        slotKey: z.string().min(1).max(64),
        storageKey: z.string().min(1).max(500),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();

      const expectedPrefix =
        `tenants/${ctx.tenantId}/smart-capture/` + `${input.sessionId}/`;

      if (
        !input.storageKey.startsWith(expectedPrefix) ||
        input.storageKey.includes("..")
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "SMART_CAPTURE_INVALID_STORAGE_KEY",
        });
      }

      const itemResult = await db.execute(sql`
        SELECT
          storage_key,
          content_type,
          declared_size_bytes
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND slot_key = ${input.slotKey}
        LIMIT 1
      `);

      const item = itemResult.rows[0] as Record<string, any> | undefined;

      if (!item || item.storage_key !== input.storageKey) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "SMART_CAPTURE_STORAGE_KEY_MISMATCH",
        });
      }

      const verified = await verifyStoredObject({
        key: input.storageKey,
        expectedContentType: item.content_type,
        expectedSize: Number(item.declared_size_bytes),
        sizeToleranceBytes: 1024,
      });

      const objectBuffer = await getStoredObjectBuffer(input.storageKey);
      const contentHash = crypto
        .createHash("sha256")
        .update(objectBuffer)
        .digest("hex");
      const duplicate = await db.execute(sql`
        SELECT slot_key
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND content_sha256 = ${contentHash}
          AND slot_key <> ${input.slotKey}
        LIMIT 1
      `);
      if (duplicate.rows[0]) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "SMART_CAPTURE_DUPLICATE_BASELINE_IMAGE",
        });
      }

      await db.execute(sql`
        UPDATE smart_capture_items
        SET
          status = 'CAPTURED',
          stored_size_bytes = ${verified.size ?? item.declared_size_bytes},
          content_sha256 = ${contentHash},
          captured_at = NOW(),
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND slot_key = ${input.slotKey}
      `);

      const progress = await db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE required = true)::int AS required_count,
          COUNT(*) FILTER (
            WHERE required = true AND status = 'CAPTURED'
          )::int AS completed_count
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);

      const row = progress.rows[0] as Record<string, any>;
      const requiredCount = Number(row.required_count ?? 0);
      const completedCount = Number(row.completed_count ?? 0);

      const completionPercent =
        requiredCount > 0
          ? Math.round((completedCount / requiredCount) * 10000) / 100
          : 0;

      const status =
        completionPercent >= 100 ? "READY_FOR_ANALYSIS" : "IN_PROGRESS";

      await db.execute(sql`
        UPDATE smart_capture_sessions
        SET
          completed_count = ${completedCount},
          completion_percent = ${completionPercent},
          status = ${status},
          updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);

      return {
        verified: true,
        requiredCount,
        completedCount,
        completionPercent,
        status,
      };
    }),

  analyze: admittedTenantProcedure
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
        SELECT
          title,
          target_type,
          completion_percent
        FROM smart_capture_sessions
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
        LIMIT 1
      `);

      const session = sessionResult.rows[0] as Record<string, any> | undefined;

      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SMART_CAPTURE_SESSION_NOT_FOUND",
        });
      }

      if (Number(session.completion_percent) < 100) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_INCOMPLETE",
        });
      }

      const itemResult = await db.execute(sql`
        SELECT
          slot_key,
          label_ar,
          storage_key,
          content_type
        FROM smart_capture_items
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
          AND status = 'CAPTURED'
          AND storage_key IS NOT NULL
        ORDER BY sequence_no ASC
        LIMIT 12
      `);

      if (!itemResult.rows.length) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SMART_CAPTURE_NO_IMAGES",
        });
      }

      await db.execute(sql`
        UPDATE smart_capture_sessions
        SET status = 'ANALYZING', updated_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND session_id = ${input.sessionId}::uuid
      `);

      try {
        const images = [];

        for (const row of itemResult.rows as Array<Record<string, any>>) {
          const buffer = await getStoredObjectBuffer(row.storage_key);

          if (buffer.length > 8 * 1024 * 1024) {
            throw new Error("SMART_CAPTURE_IMAGE_TOO_LARGE");
          }

          images.push({
            label: String(row.label_ar),
            mimeType: row.content_type as
              "image/jpeg" | "image/png" | "image/webp",
            base64: buffer.toString("base64"),
          });
        }

        const result = await hrbVisionAnalysis({
          tenantId: ctx.tenantId,
          userId: String(ctx.user.id),
          externalProcessingApproved: input.externalProcessingApproved,
          images,
          prompt: `
أنت محرك HRB Smart Capture لتحليل المواقع التشغيلية.

اسم جلسة التصوير:
${session.title}

نوع الموقع:
${session.target_type}

حلل الصور فقط وفق ما يظهر بصرياً.
لا تفترض معلومات غير مرئية.
لا تتعرف على هوية الأشخاص.
لا تستنتج صفات حساسة عن الأشخاص.
لا تعتبر أي قراءة أو جسم غير واضح حقيقة مؤكدة.

أعد JSON واحداً فقط بالشكل التالي:

{
  "summary_ar": "ملخص تنفيذي عربي",
  "site_type": "نوع الموقع المستنتج بصرياً",
  "detected_areas": [
    {
      "name": "اسم المنطقة",
      "confidence": 0.0
    }
  ],
  "assets": [
    {
      "name": "الأصل أو المعدة",
      "condition": "جيد|يحتاج مراجعة|غير واضح",
      "confidence": 0.0
    }
  ],
  "operational_findings": [
    {
      "finding": "الملاحظة",
      "severity": "LOW|MEDIUM|HIGH",
      "confidence": 0.0
    }
  ],
  "safety_findings": [
    {
      "finding": "ملاحظة السلامة",
      "severity": "LOW|MEDIUM|HIGH|CRITICAL",
      "confidence": 0.0
    }
  ],
  "missing_views": [
    "اللقطات غير الكافية أو غير الواضحة"
  ],
  "recommended_next_captures": [
    {
      "label": "اسم اللقطة",
      "instruction": "طريقة التصوير المطلوبة"
    }
  ],
  "completion_quality": "GOOD|ACCEPTABLE|NEEDS_MORE_CAPTURE",
  "confidence": 0.0
}

يجب أن تكون confidence بين 0 و1.
          `.trim(),
        });

        const analysis = parseAnalysis(result.text);
        const confidence = confidenceFrom(analysis);
        const summary =
          typeof analysis.summary_ar === "string"
            ? analysis.summary_ar
            : result.text.slice(0, 4000);

        const analysisJson = JSON.stringify({
          ...analysis,
          _hrb: {
            model: result.model,
            correlationId: result.correlationId,
            latencyMs: result.latencyMs,
            usage: result.usage,
          },
        });

        await db.execute(sql`
          UPDATE smart_capture_sessions
          SET
            status = 'COMPLETED',
            analysis = ${analysisJson}::jsonb,
            analysis_summary = ${summary},
            analysis_confidence = ${confidence},
            analyzed_at = NOW(),
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);

        return {
          success: true,
          analysis,
          model: result.model,
          correlationId: result.correlationId,
          latencyMs: result.latencyMs,
        };
      } catch (error) {
        await db.execute(sql`
          UPDATE smart_capture_sessions
          SET
            status = 'ANALYSIS_FAILED',
            updated_at = NOW()
          WHERE tenant_id = ${ctx.tenantId}
            AND session_id = ${input.sessionId}::uuid
        `);

        console.error(
          "[HRB Smart Capture] analysis failed:",
          error instanceof Error ? error.message : "UNKNOWN_ERROR"
        );

        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "SMART_CAPTURE_ANALYSIS_FAILED",
        });
      }
    }),
});
