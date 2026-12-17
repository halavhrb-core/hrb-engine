import { localMode, prepareLocal } from "../../shared/growth-local";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  AI_BUSINESS_SERVICES,
  AI_CUSTOMER_EXPERIENCE_POLICY,
  AI_SERVICE_ACTION_MODES,
  AI_SERVICE_IDS,
  getAiBusinessService,
  type AiServiceActionMode,
} from "../../shared/ai-business-services";
import { aiErrorToArabic, hrbChatCompletion, type ChatMessage } from "../_core/aiProviderAdapter";
import { detectSensitiveData } from "../_core/privacyGate";
import { admittedEnterpriseProcedure, enterpriseProcedure, router } from "../_core/trpc";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";

import { assertContentArtifacts, CONTENT_SERVICE_KINDS, requiresContentArtifact } from "../../shared/content-production";

import { proofreadInput, mediaInput, proofreadLocal, prepareMediaLocal } from "../services/localContentTools";

const factMapSchema = z.record(z.string().trim().min(1).max(80), z.string().trim().max(1200))
  .refine((value) => Object.keys(value).length <= 30, "الحد الأقصى 30 معلومة لكل طلب");

const structuredResultSchema = z.object({
  status: z.enum(["READY", "NEEDS_INPUT"]),
  summary: z.string().max(2000),
  recommendation: z.string().max(3000),
  steps: z.array(z.string().max(1000)).max(12),
  evidence_gaps: z.array(z.string().max(500)).max(12),
  required_inputs: z.array(z.string().max(500)).max(12),
  metrics: z.array(z.object({ label: z.string().max(120), value: z.string().max(300) })).max(12),
  artifacts: z.array(z.object({
    kind: z.enum(["ARTICLE", "AD_COPY", "SOCIAL_POST", "VIDEO_SCRIPT"]),
    title: z.string().trim().min(1).max(240),
    body: z.string().trim().min(1).max(24000),
    channel: z.string().max(80),
    reviewStatus: z.literal("DRAFT_REQUIRES_REVIEW"),
  }).strict()).max(10).default([]),
  proposed_actions: z.array(z.object({
    action: z.string().max(800),
    external_effect: z.boolean(),
  })).max(12),
}).strict();

type StructuredResult = z.infer<typeof structuredResultSchema>;

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeJsonParse(value: string): StructuredResult {
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    throw new Error("UNSTRUCTURED_MODEL_OUTPUT");
  }
  return structuredResultSchema.parse(JSON.parse(trimmed));
}

function requiredModePermission(mode: AiServiceActionMode): string {
  if (mode === "PREPARE") return "ai_services_prepare";
  if (mode === "EXECUTE") return "ai_services_execute";
  return "ai_services";
}

function assertModePermission(mode: AiServiceActionMode, permissions: readonly string[]): void {
  const required = requiredModePermission(mode);
  if (!permissions.includes(required)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: mode === "PREPARE"
        ? "لا يملك الحساب صلاحية تجهيز مواد أو خطط ذكية"
        : mode === "EXECUTE"
          ? "لا يملك الحساب صلاحية طلب تنفيذ خدمة ذكية"
          : "لا يملك الحساب صلاحية استخدام الخدمة الذكية",
    });
  }
}

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "سجل خدمات HRB غير متاح مؤقتاً" });
  }
  return db;
}

function buildMessages(input: {
  labelAr: string;
  descriptionAr: string;
  serviceId: string;
  mode: string;
  objective: string;
  facts: Record<string, string>;
  sourceRefs: string[];
}): ChatMessage[] {
  const schema = {
    status: "READY | NEEDS_INPUT",
    summary: "string",
    recommendation: "string",
    steps: ["string"],
    evidence_gaps: ["string"],
    required_inputs: ["string"],
    metrics: [{ label: "string", value: "string" }],
    artifacts: [{ kind: "ARTICLE | AD_COPY | SOCIAL_POST | VIDEO_SCRIPT", title: "string", body: "المادة الكاملة", channel: "string", reviewStatus: "DRAFT_REQUIRES_REVIEW" }],
    proposed_actions: [{ action: "string", external_effect: false }],
  };

  return [
    {
      role: "system",
      content: [
        "أنت وكيل عمل داخلي في منصة HRB ولست واجهة محادثة مع العميل.",
        "نفذ مهمة الخدمة فقط من الحقائق والمصادر التي قدمتها HRB. لا تخترع أسعاراً أو عملاء أو منافسين أو نتائج بحث لم تُقدّم لك.",
        "إذا كانت المعلومات غير كافية فاجعل status=NEEDS_INPUT واذكر المطلوب في required_inputs بدلاً من التخمين.",
        "لا تعرض اسم مزود الذكاء أو النموذج، ولا تطلب أسراراً أو بيانات شخصية، ولا تنفذ إرسالاً أو نشراً أو إنفاقاً أو تغيير صلاحيات.",
        requiresContentArtifact(input.serviceId, input.mode)
          ? `أنتج المادة الكاملة في artifacts بالنوع ${CONTENT_SERVICE_KINDS[input.serviceId]}، وليس توصية بكتابتها. المقال لا يقل عن 400 حرف؛ غيره لا يقل عن 80 حرف. فيديو يعني سيناريو ومشاهد وتوقيت، وليس ملف فيديو منجزاً. ضع كل مادة كمسودة تتطلب مراجعة. لا تخترع مزايا أو أسعاراً أو وعوداً. عند نقص حقيقة لازمة أعد NEEDS_INPUT. لا تستخدم HTML أو سكربتات.`
          : "أعد artifacts=[] إن لم تكن المهمة إنتاج مادة تحريرية.",
        "أعد JSON واحداً صالحاً فقط بلا Markdown وبالمفاتيح المحددة حرفياً.",
        `المخطط المطلوب: ${JSON.stringify(schema)}`,
      ].join("\n"),
    },
    {
      role: "user",
      content: JSON.stringify({
        service: { id: input.serviceId, label: input.labelAr, description: input.descriptionAr },
        action_mode: input.mode,
        objective: input.objective,
        supplied_facts: input.facts,
        source_refs: input.sourceRefs,
      }),
    },
  ];
}

export const aiBusinessServicesRouter = router({
  proofread: admittedEnterpriseProcedure("ai_services", "ai_services_prepare").input(proofreadInput)
    .mutation(({ctx,input}) => proofreadLocal(ctx,input)),
  prepareMedia: admittedEnterpriseProcedure("ai_services", "ai_services_prepare").input(mediaInput)
    .mutation(({ctx,input}) => prepareMediaLocal(ctx,input)),
  catalog: enterpriseProcedure("ai_services", "ai_services").query(() => ({
    experience: AI_CUSTOMER_EXPERIENCE_POLICY,
    actionModes: AI_SERVICE_ACTION_MODES,
    services: AI_BUSINESS_SERVICES,
  })),

  recent: enterpriseProcedure("ai_services", "ai_services")
    .input(z.object({ limit: z.number().int().min(1).max(50).default(20) }).optional())
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const limit = input?.limit ?? 20;
      const rows = await db.execute(sql`
        SELECT action_id, service_id, action_mode, execution_policy, status,
               approval_required, approved_at, correlation_id, created_at, updated_at
        FROM ai_business_service_actions
        WHERE tenant_id = ${ctx.tenantId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `);
      return {
        actions: rows.rows.map((row: any) => ({
          actionId: String(row.action_id),
          serviceId: String(row.service_id),
          mode: String(row.action_mode),
          executionPolicy: String(row.execution_policy),
          status: String(row.status),
          approvalRequired: Boolean(row.approval_required),
          approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
          correlationId: String(row.correlation_id),
          createdAt: new Date(row.created_at).toISOString(),
          updatedAt: new Date(row.updated_at).toISOString(),
        })),
      };
    }),

  detail: enterpriseProcedure("ai_services", "ai_services")
    .input(z.object({ actionId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const rows = await db.execute(sql`
        SELECT action_id, service_id, action_mode, status, result_snapshot, correlation_id
        FROM ai_business_service_actions
        WHERE action_id = ${input.actionId}::uuid AND tenant_id = ${ctx.tenantId}
        LIMIT 1
      `);
      if (!rows.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "المادة غير موجودة" });
      return rows.rows[0];
    }),

  run: admittedEnterpriseProcedure("ai_services", "ai_services")
    .input(z.object({
      serviceId: z.enum(AI_SERVICE_IDS),
      mode: z.enum(AI_SERVICE_ACTION_MODES),
      objective: z.string().trim().min(3).max(1200),
      facts: factMapSchema.default({}),
      sourceRefs: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
      allowExternalProcessing: z.boolean().default(false),
      idempotencyKey: z.string().regex(/^[A-Za-z0-9:_-]{8,96}$/).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      assertModePermission(input.mode, ctx.enterpriseAccess.permissions);

      const db = await requireDb();
      const tenantId = ctx.tenantId;
      const userId = Number(ctx.user!.id);
      const service = getAiBusinessService(input.serviceId);
      const missingRequiredInputs = service.inputFields
        .filter(field => field.required && !String(input.facts[field.key] ?? "").trim())
        .map(field => field.labelAr);
      if (missingRequiredInputs.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `أكمل المدخلات المطلوبة لهذه الخدمة: ${missingRequiredInputs.join("، ")}`,
        });
      }
      const actionId = randomUUID();
      const correlationId = randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
      const normalizedPayload = JSON.stringify({
        serviceId: input.serviceId,
        mode: input.mode,
        objective: input.objective,
        facts: input.facts,
        sourceRefs: input.sourceRefs,
      });
      const idempotencyKey = input.idempotencyKey ?? sha256(`${tenantId}:${userId}:${normalizedPayload}`).slice(0, 64);

      if (detectSensitiveData(normalizedPayload).length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "أزل البيانات الشخصية أو الحساسة قبل التحليل." });
      }
      const digest = sha256(normalizedPayload);

      const inserted = await db.execute(sql`
        INSERT INTO ai_business_service_actions
          (action_id, tenant_id, requested_by, service_id, action_mode, execution_policy,
           status, request_snapshot, approval_required, idempotency_key, correlation_id)
        VALUES
          (${actionId}::uuid, ${tenantId}, ${userId}, ${service.id}, ${input.mode}, ${service.executionPolicy},
           'PROCESSING', ${JSON.stringify({ objective: input.objective, facts: input.facts, sourceRefs: input.sourceRefs, digest, localOnly: true })}::jsonb,
           false, ${idempotencyKey}, ${correlationId})
        ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
        RETURNING action_id
      `);

      if (inserted.rows.length === 0) {
        const existing = await db.execute(sql`
          SELECT action_id, service_id, action_mode, status, result_snapshot, approval_required, correlation_id
          FROM ai_business_service_actions
          WHERE tenant_id = ${tenantId} AND idempotency_key = ${idempotencyKey}
            AND requested_by = ${userId} AND request_snapshot->>'digest' = ${digest}
          LIMIT 1
        `);
        const row = existing.rows[0] as any;
        if (!row) throw new TRPCError({ code: "CONFLICT", message: "تعذر استعادة الطلب المكرر" });
        return {
          actionId: String(row.action_id),
          serviceId: String(row.service_id),
          mode: String(row.action_mode),
          status: String(row.status),
          result: row.result_snapshot as StructuredResult,
          approvalRequired: Boolean(row.approval_required),
          correlationId: String(row.correlation_id),
          deduplicated: true,
        };
      }

      const messages = buildMessages({
        labelAr: service.labelAr,
        descriptionAr: service.descriptionAr,
        serviceId: service.id,
        mode: input.mode,
        objective: input.objective,
        facts: input.facts,
        sourceRefs: input.sourceRefs,
      });

      try {
        const completion = await hrbChatCompletion({
          messages,
          tenant_id: tenantId,
          user_id: String(userId),
          session_id: correlationId,
          agent_id: `ai-business:${service.id}:${input.mode.toLowerCase()}`,
          workflow_id: `ai-business:${service.id}`,
          max_tokens: 8000,
          local_only: true,
          external_processing_approved: false,
        });
        const raw = completion.choices[0]?.message?.content ?? "";
        const result = safeJsonParse(raw);
        if (result.proposed_actions.some(action => action.external_effect)) {
          throw new Error("LOCAL_EFFECT_NOT_ALLOWED");
        }
        assertContentArtifacts(service.id, input.mode, result.status, result.artifacts);

        const approvalRequired =
          input.mode === "EXECUTE" && service.executionPolicy === "APPROVAL_GATED_EXTERNAL_EFFECT";
        const status = result.status === "NEEDS_INPUT"
          ? "NEEDS_INPUT"
          : approvalRequired
            ? "AWAITING_APPROVAL"
            : input.mode === "EXECUTE" && service.executionPolicy === "READ_ONLY_ANALYSIS"
              ? "COMPLETED_READ_ONLY"
              : input.mode === "EXECUTE" && service.executionPolicy === "INTERNAL_ARTIFACT"
                ? "PREPARED_INTERNAL"
                : "READY";

        await db.execute(sql`
          UPDATE ai_business_service_actions
          SET status = ${status},
              result_snapshot = ${JSON.stringify(result)}::jsonb,
              approval_required = ${approvalRequired},
              updated_at = now()
          WHERE action_id = ${actionId}::uuid AND tenant_id = ${tenantId}
        `);

        await recordAuditEvent({
          userId,
          tenantId,
          action: "ai_business_service_action",
          entityType: "ai_business_service",
          entityId: actionId,
          metadata: {
            serviceId: service.id,
            mode: input.mode,
            status,
            approvalRequired,
            requiredPermission: requiredModePermission(input.mode),
            localOnly: true, externalCostHalalas: 0, sourceDigest: digest, resultDigest: sha256(raw),
            correlationId,
          },
          auditStatus: approvalRequired ? "pending_approval" : "success",
        });

        return {
          actionId,
          serviceId: service.id,
          mode: input.mode,
          status,
          result,
          approvalRequired,
          correlationId,
          deduplicated: false,
        };
      } catch (error) {
        await db.execute(sql`
          UPDATE ai_business_service_actions
          SET status = 'FAILED', updated_at = now()
          WHERE action_id = ${actionId}::uuid AND tenant_id = ${tenantId}
        `).catch(() => undefined);
        const safe = aiErrorToArabic(error);
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: safe.message || "تعذر إكمال خدمة HRB بصورة موثوقة",
        });
      }
    }),

  runLocal: admittedEnterpriseProcedure("ai_services", "ai_services")
    .input(z.object({
      serviceId: z.enum(AI_SERVICE_IDS),
      objective: z.string().trim().min(3).max(1200),
      facts: factMapSchema,
      idempotencyKey: z.string().regex(/^[A-Za-z0-9:_-]{8,96}$/).optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      const service = getAiBusinessService(input.serviceId);
      const mode = localMode(service);
      assertModePermission(mode, ctx.enterpriseAccess.permissions);
      const tenantId = ctx.tenantId;
      const userId = Number(ctx.user!.id);
      const facts = Object.fromEntries(Object.entries(input.facts).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
      let prepared: ReturnType<typeof prepareLocal>;
      try { prepared = prepareLocal(service, facts, input.objective); }
      catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "تحقق من الحقول والمرجع والفترة. استخدم أعداداً موجبة للمقام ونسبة لا تتجاوز ١٠٠٪ عند حساب حصة من مجموع." });
      }
      const { result, status, approvalRequired } = prepared;
      const digest = sha256(JSON.stringify([tenantId, userId, service.id, input.objective, facts]));
      // A dot separates local keys from all keys accepted by the legacy remote procedure.
      const key = "local.v1." + sha256(JSON.stringify([tenantId, userId, input.idempotencyKey ?? digest]));
      const actionId = randomUUID();
      const correlationId = randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
      const db = await requireDb();
      const inserted = await db.execute(sql`
        INSERT INTO ai_business_service_actions
          (action_id, tenant_id, requested_by, service_id, action_mode, execution_policy, status,
           request_snapshot, result_snapshot, approval_required, idempotency_key, correlation_id)
        VALUES (${actionId}::uuid, ${tenantId}, ${userId}, ${service.id}, ${mode}, ${service.executionPolicy},
          ${status}, ${JSON.stringify({objective: input.objective, facts, digest, localOnly:true})}::jsonb,
          ${JSON.stringify(result)}::jsonb, ${approvalRequired}, ${key}, ${correlationId})
        ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
        RETURNING action_id
      `);
      if (inserted.rows.length === 0) {
        const existing = await db.execute(sql`
          SELECT action_id, status, result_snapshot, approval_required, correlation_id
          FROM ai_business_service_actions
          WHERE tenant_id = ${tenantId} AND requested_by = ${userId} AND idempotency_key = ${key}
            AND request_snapshot->>'digest' = ${digest} AND service_id = ${service.id}
          LIMIT 1
        `);
        const row = existing.rows[0] as Record<string, unknown> | undefined;
        if (!row) throw new TRPCError({ code: "CONFLICT", message: "استخدم مفتاحاً مستقلاً عند تغيير محتوى الطلب." });
        return {actionId:String(row.action_id), serviceId:service.id, mode, status:String(row.status),
          result:row.result_snapshot as typeof result, approvalRequired:Boolean(row.approval_required),
          correlationId:String(row.correlation_id), deduplicated:true};
      }
      await recordAuditEvent({
        userId, tenantId, action:"ai_business_service_action", entityType:"ai_business_service",
        entityId:actionId, metadata:{serviceId:service.id, mode, status, approvalRequired, correlationId,
          localOnly:true, externalCostHalalas:0, sourceDigest:digest, resultDigest:sha256(JSON.stringify(result)), requiredPermission:requiredModePermission(mode)},
        auditStatus:approvalRequired ? "pending_approval" : "success",
      });
      return {actionId, serviceId:service.id, mode, status, result, approvalRequired, correlationId, deduplicated:false};
    }),

  approveExternalAction: admittedEnterpriseProcedure("ai_services", "ai_services_approve")
    .input(z.object({ actionId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = ctx.tenantId;
      const userId = Number(ctx.user!.id);
      const updated = await db.execute(sql`
        UPDATE ai_business_service_actions
        SET status = 'APPROVED_PENDING_DISPATCH', approved_by = ${userId}, approved_at = now(), updated_at = now()
        WHERE action_id = ${input.actionId}::uuid
          AND tenant_id = ${tenantId}
          AND status = 'AWAITING_APPROVAL'
          AND approval_required = true
        RETURNING action_id, service_id, action_mode, status, correlation_id
      `);
      if (updated.rows.length === 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "الطلب غير موجود أو لا ينتظر موافقة" });
      }
      await recordAuditEvent({
        userId,
        tenantId,
        action: "ai_business_service_approved",
        entityType: "ai_business_service",
        entityId: input.actionId,
        metadata: { status: "APPROVED_PENDING_DISPATCH", requiredPermission: "ai_services_approve" },
        auditStatus: "success",
      });
      return updated.rows[0];
    }),
});
