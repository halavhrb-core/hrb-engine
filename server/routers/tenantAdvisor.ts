import { businessScope, MERCHANT_ADVISOR_POLICY } from "../../shared/merchant-advisor-policy";
import { routeTenantAgent, withoutTenantAgentHistory } from "../services/tenantAgentRouting";
import { businessRoomReport } from "../services/businessRoomReport";
import { accountingBaselineRouter } from "./accountingBaseline";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { operationsSnapshot } from "../services/operationsSnapshot";
import { assertEnterpriseAccess } from "../auth/enterpriseAccess";

import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";
import {
  assertLegalDataAdmission,
  assertUserConsent,
  evaluateLegalDataAdmission,
  getConsentStatus,
} from "../_core/legalDataAdmission";
import { assertExternalTextAllowed } from "../_core/privacyGate";
import { getN8nRouterUrl, getProviderState, hrbChatCompletion } from "../_core/aiProviderAdapter";
import { router, tenantProcedure, admittedEnterpriseProcedure } from "../_core/trpc";
import {
  businessActivityUsesSmartCapture,
  isBusinessActivityId,
} from "../../shared/business-activities";

const historyMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1600),
});

const askSchema = z.object({
  message: z.string().trim().min(1).max(1800),
  history: z.array(historyMessage).max(8).default([]),
  requestId: z.string().uuid().optional(),
});

type GuidanceItem = {
  code: string;
  priority: "critical" | "high" | "normal";
  title: string;
  detail: string;
  actionPath: string | null;
  actionLabel: string | null;
};

function configured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function storageConfigured(): boolean {
  return [
    "HRB_S3_BUCKET",
    "HRB_S3_REGION",
    "HRB_S3_ACCESS_KEY_ID",
    "HRB_S3_SECRET_ACCESS_KEY",
  ].every(configured);
}

function managedTextAiConfigured(): boolean {
  return Boolean(getN8nRouterUrl())
    || (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true"
      && (configured("OPENAI_API_KEY") || configured("DEEPSEEK_API_KEY")));
}


async function dbOrThrow() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "تعذر قراءة حالة المؤسسة حالياً",
    });
  }
  return db;
}

async function tenantContext(tenantId: string) {
  const db = await dbOrThrow();

  const tenantResult = await db.execute(sql`
    SELECT id, name, plan, is_active
    FROM tenants
    WHERE id = ${tenantId}
    LIMIT 1
  `);

  const tenant = tenantResult.rows[0] as Record<string, unknown> | undefined;
  if (!tenant) {
    throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على المؤسسة" });
  }

  let template: Record<string, unknown> | null = null;
  let setupSteps: Array<Record<string, unknown>> = [];
  let latestCapture: Record<string, unknown> | null = null;
  let directVisionProvider = false;
  let directTextProviderConfigured = false;
  let directTextProviderState = "NOT_CONFIGURED";

  try {
    const result = await db.execute(sql`
      SELECT template_id, state, updated_at
      FROM tenant_sector_template_configs
      WHERE tenant_id = ${tenantId}
        AND archived_at IS NULL
      LIMIT 1
    `);
    template = (result.rows[0] as Record<string, unknown> | undefined) ?? null;
  } catch {
    template = null;
  }

  try {
    const result = await db.execute(sql`
      SELECT step_code, state, updated_at
      FROM tenant_setup_progress
      WHERE tenant_id = ${tenantId}
      ORDER BY step_code
    `);
    setupSteps = result.rows as Array<Record<string, unknown>>;
  } catch {
    setupSteps = [];
  }

  try {
    const result = await db.execute(sql`
      SELECT session_id, title, target_type, status, completed_count,
             required_count, completion_percent, analysis_summary,
             analysis_confidence, updated_at
      FROM smart_capture_sessions
      WHERE tenant_id = ${tenantId}
      ORDER BY updated_at DESC
      LIMIT 1
    `);
    latestCapture = (result.rows[0] as Record<string, unknown> | undefined) ?? null;
  } catch {
    latestCapture = null;
  }

  try {
    const result = await db.execute(sql`
      SELECT provider_type, connection_status
      FROM ai_providers
      WHERE tenant_id = ${tenantId}
        AND provider_type IN ('openai', 'deepseek')
        AND is_active = true
        AND api_key_encrypted IS NOT NULL
      ORDER BY is_default DESC, id ASC
    `);
    const rows = result.rows as Array<{ provider_type?: unknown; connection_status?: unknown }>;
    directTextProviderConfigured = rows.length > 0;
    const healthy = rows.find((row) => row.connection_status === "ACTIVE");
    directTextProviderState = String(healthy?.connection_status ?? rows[0]?.connection_status ?? "NOT_CONFIGURED");
    directVisionProvider = rows.some((row) => row.provider_type === "openai" && row.connection_status === "ACTIVE");
  } catch {
    directVisionProvider = false;
  }

  return {
    tenant: {
      id: String(tenant.id),
      name: String(tenant.name),
      plan: String(tenant.plan ?? ""),
      active: Boolean(tenant.is_active),
    },
    template,
    setupSteps,
    latestCapture,
    directVisionProvider,
    directTextProviderConfigured,
    directTextProviderState,
  };
}

function operationEntry(templateId: string | null): { path: string; label: string } {
  switch (templateId) {
    case "SUPERMARKET_GROCERY":
    case "RESTAURANT_BUFFET":
      return { path: "/retail", label: "فتح المبيعات" };
    case "SPARE_PARTS":
      return { path: "/inventory/spare-parts", label: "فتح الأصناف" };
    case "WORKSHOP":
      return { path: "/sectors/maintenance", label: "فتح الصيانة" };
    case "LOGISTICS":
      return { path: "/logistics/shipments", label: "فتح الشحن والتوصيل" };
    case "FACTORY":
      return { path: "/sectors/manufacturing", label: "فتح الإنتاج" };
    case "FARM_AGRICULTURE":
      return { path: "/sectors/agriculture", label: "فتح الإنتاج الميداني" };
    case "MULTI_BRANCH_COMPANY":
      return { path: "/locations", label: "فتح الفروع والمواقع" };
    default:
      return { path: "/crm", label: "فتح العملاء والمبيعات" };
  }
}

function smartCaptureRelevant(templateId: string | null): boolean {
  return isBusinessActivityId(templateId)
    ? businessActivityUsesSmartCapture(templateId)
    : false;
}

function buildGuidance(input: {
  admissionAllowed: boolean;
  aiConsent: boolean;
  storageReady: boolean;
  textAiReady: boolean;
  visionReady: boolean;
  templateId: string | null;
  templateState: string | null;
  capturePercent: number | null;
  captureStatus: string | null;
  setupSteps: Array<{ step: string; state: string }>;
}): GuidanceItem[] {
  const guidance: GuidanceItem[] = [];

  if (!input.templateId) {
    guidance.push({
      code: "BUSINESS_PROFILE_REQUIRED",
      priority: "high",
      title: "أكمل بيانات المؤسسة",
      detail: "اكتب اسم المؤسسة ووصف عملها حتى تجهز HRB خدماتها تلقائياً دون اختيار قطاع أو قالب.",
      actionPath: "/onboarding",
      actionLabel: "إكمال بيانات المؤسسة",
    });
  } else if (input.templateState !== "APPLIED") {
    guidance.push({
      code: "SERVICE_CONFIGURATION_PENDING",
      priority: "high",
      title: "تهيئة خدمات المؤسسة قيد الاكتمال",
      detail: "راجع بيانات المؤسسة لإكمال تجهيز الخدمات المفعلة للحساب.",
      actionPath: "/onboarding",
      actionLabel: "مراجعة بيانات المؤسسة",
    });
  }

  if (!input.admissionAllowed) {
    guidance.push({
      code: "LEGAL_ADMISSION",
      priority: "critical",
      title: "أكمل تفعيل المؤسسة قبل إدخال البيانات الحقيقية",
      detail: "HRB تمنع الصور والبيانات التشغيلية الحقيقية حتى يكتمل التحقق والخصوصية والعزل والإقامة والاشتراك.",
      actionPath: "/advisor",
      actionLabel: null,
    });
  }

  if (smartCaptureRelevant(input.templateId)) {
    if (!input.storageReady) {
      guidance.push({
        code: "CAPTURE_STORAGE_PENDING",
        priority: "critical",
        title: "المسح الذكي ينتظر تخزين HRB الآمن",
        detail: "لن تطلب المنصة صوراً حقيقية قبل جاهزية التخزين المعتمد؛ تبقى الخدمة غير معروضة كخدمة مكتملة حتى تتحقق الجاهزية.",
        actionPath: null,
        actionLabel: null,
      });
    } else if (input.capturePercent == null) {
      guidance.push({
        code: "START_SMART_CAPTURE",
        priority: "high",
        title: "ابدأ المسح الذكي لموقع المؤسسة",
        detail: "تظهر هذه الخطوة لأن خدمات المؤسسة المفعلة تستفيد من توثيق الموقع. لا تُعتبر النتيجة مكتملة قبل اكتمال التغطية والتحليل المعتمد.",
        actionPath: "/smart-capture",
        actionLabel: "بدء المسح الذكي",
      });
    } else if (input.capturePercent < 100) {
      guidance.push({
        code: "CONTINUE_SMART_CAPTURE",
        priority: "high",
        title: `أكمل جولة الموقع — ${Math.round(input.capturePercent)}%`,
        detail: "HRB يحتفظ بنسبة الاكتمال ويعيد توجيه المستخدم إلى الأجزاء الناقصة بدلاً من ادعاء نتيجة كاملة.",
        actionPath: "/smart-capture",
        actionLabel: "متابعة المسح",
      });
    } else if (input.captureStatus !== "COMPLETED" && !input.visionReady) {
      guidance.push({
        code: "VISION_PENDING",
        priority: "normal",
        title: "اكتمل الجمع وتنتظر مرحلة التحليل",
        detail: "لن تعرض HRB نتيجة تحليل قبل جاهزية محرك الرؤية المعتمد لهذه المؤسسة.",
        actionPath: "/smart-capture",
        actionLabel: "فتح حالة المسح",
      });
    }
  }

  if (!input.aiConsent) {
    guidance.push({
      code: "AI_CONSENT",
      priority: "normal",
      title: "فعّل المستشار التشغيلي للمؤسسة",
      detail: "المستشار لا يرسل نصاً إلى مزود خارجي قبل موافقتك الصريحة، ويمكن سحب الموافقة في أي وقت.",
      actionPath: "/privacy",
      actionLabel: "مركز الخصوصية",
    });
  } else if (!input.textAiReady) {
    guidance.push({
      code: "AI_GATEWAY_PENDING",
      priority: "normal",
      title: "المستشار التشغيلي ينتظر قناة الذكاء المعتمدة",
      detail: "واجهة المساعد موجودة، ولن تعرض إجابات مصطنعة قبل توفر مسار ذكاء فعلي.",
      actionPath: null,
      actionLabel: null,
    });
  }

  const incomplete = input.setupSteps.filter((step) => step.state !== "READY" && step.state !== "RECONCILED");
  if (input.admissionAllowed && input.templateId && incomplete.length > 0) {
    guidance.push({
      code: "BUSINESS_SETUP_PROGRESS",
      priority: "normal",
      title: "تابع تجهيز المؤسسة",
      detail: `تبقى ${incomplete.length} خطوات إعداد تحتاج متابعة؛ HRB يعرضها وفق حالة المؤسسة ولا يفترض بيانات غير موجودة.`,
      actionPath: "/tasks",
      actionLabel: "فتح مهام الإعداد",
    });
  }

  if (guidance.length === 0) {
    const entry = operationEntry(input.templateId);
    guidance.push({
      code: "READY_FOR_OPERATIONS",
      priority: "normal",
      title: "المؤسسة جاهزة للانتقال إلى التشغيل",
      detail: "ابدأ من إحدى خدمات المؤسسة المفعلة، ثم اربط فقط المصادر التي تحتاجها. لا تعرض HRB إضافات غير مفعلة للحساب.",
      actionPath: entry.path,
      actionLabel: entry.label,
    });
  }

  return guidance;
}

export const tenantAdvisorRouter = router({
  commandOptions: tenantProcedure.query(async ({ctx}) => (await import("../services/tenantCommandExecution")).tenantCommandOptions(ctx)),
  commandHistory: tenantProcedure.query(async ({ctx}) => (await import("../services/tenantCommandExecution")).recentTenantCommands(ctx)),
  executeCommand: tenantProcedure.input(z.object({commandId:z.string().min(3).max(64),values:z.record(z.string().max(64),z.string().max(500)),requestId:z.string().uuid(),consent:z.literal(true)}).strict())
    .mutation(async ({ctx,input}) => (await import("../services/tenantCommandExecution")).executeTenantCommand(ctx,input)),
  dailyReport: admittedEnterpriseProcedure("dashboard", "dashboard").query(({ ctx }) =>
    businessRoomReport(ctx.enterpriseAccess, date => accountingBaselineRouter.createCaller(ctx).incomeStatement({ dateFrom: date, dateTo: date }))),

  status: tenantProcedure.query(async ({ ctx }) => {
    const context = await tenantContext(ctx.tenantId);
    const [admission, consent] = await Promise.all([
      evaluateLegalDataAdmission(ctx.tenantId),
      getConsentStatus(ctx.tenantId, ctx.user.id),
    ]);

    // Hints for the controls only. Every invocation is authorized again below.
    const agentAccess = admission.allowed && ctx.user.status === "active" && ctx.user.tenantId === ctx.tenantId
      ? await assertEnterpriseAccess(ctx.user, "dashboard", "dashboard").catch(() => null)
      : null;
    const canUseTeam = agentAccess !== null && agentAccess.tenantId === ctx.tenantId
      && agentAccess.enabledModules.includes("dashboard") && agentAccess.permissions.includes("dashboard");
    const equipmentAccess = canUseTeam && agentAccess?.enabledModules.includes("maintenance") === true
      && agentAccess.permissions.includes("inventory");

    const capturePercent = context.latestCapture?.completion_percent == null
      ? null
      : Number(context.latestCapture.completion_percent);
    const captureStatus = context.latestCapture?.status == null
      ? null
      : String(context.latestCapture.status);
    const templateId = context.template?.template_id == null
      ? null
      : String(context.template.template_id);
    const templateState = context.template?.state == null
      ? null
      : String(context.template.state);

    const storageReady = storageConfigured();
    const textAiConfigured = managedTextAiConfigured() || context.directTextProviderConfigured;
    const n8nRuntimeState = getProviderState("n8n");
    const externalEnabled = process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true";
    const textAiReady = externalEnabled && (context.directTextProviderState === "ACTIVE"
      || (Boolean(getN8nRouterUrl()) && n8nRuntimeState === "ACTIVE"));
    const canAttemptTextAi = externalEnabled && textAiConfigured;
    const visionReady = context.directVisionProvider
      || (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true" && configured("OPENAI_API_KEY"));

    const setupSteps = context.setupSteps.map((step) => ({
      step: String(step.step_code ?? ""),
      state: String(step.state ?? "NOT_STARTED"),
    }));

    return {
      tenant: context.tenant,
      team: { available: canUseTeam, equipment: equipmentAccess },
      template: {
        id: templateId,
        state: templateState,
      },
      admission,
      consent: {
        aiExternalProcessing: consent.ai_external_processing === true,
      },
      ai: {
        managedTextGatewayConfigured: textAiConfigured,
        managedTextGatewayState: n8nRuntimeState,
        directTextProviderState: context.directTextProviderState,
        directVisionConfigured: visionReady,
        textGatewayHealthy: textAiReady,
        canUseAdvisor: admission.allowed && consent.ai_external_processing === true && canAttemptTextAi,
      },
      privateMediaReady: canUseTeam && storageReady &&
        !!process.env.HRB_S3_ENDPOINT?.trim().startsWith("https://") &&
        !process.env.HRB_S3_PUBLIC_BASE_URL?.trim(),
      capture: {
        storageConfigured: storageReady,
        startAllowed: admission.allowed && storageReady,
        latest: context.latestCapture
          ? {
              sessionId: String(context.latestCapture.session_id),
              title: String(context.latestCapture.title ?? ""),
              targetType: String(context.latestCapture.target_type ?? ""),
              status: captureStatus,
              completionPercent: capturePercent ?? 0,
              analysisSummary: context.latestCapture.analysis_summary == null
                ? null
                : String(context.latestCapture.analysis_summary),
              analysisConfidence: context.latestCapture.analysis_confidence == null
                ? null
                : Number(context.latestCapture.analysis_confidence),
              updatedAt: context.latestCapture.updated_at ?? null,
            }
          : null,
      },
      setupSteps,
      guidance: buildGuidance({
        admissionAllowed: admission.allowed,
        aiConsent: consent.ai_external_processing === true,
        storageReady,
        textAiReady,
        visionReady,
        templateId,
        templateState,
        capturePercent,
        captureStatus,
        setupSteps,
      }),
      refreshedAt: new Date().toISOString(),
    };
  }),

  ask: tenantProcedure
    .input(askSchema)
    .mutation(async ({ ctx, input }) => {
      const { handleTenantCommand } = await import("../services/tenantCommandExecution");
      const commandResult = await handleTenantCommand(ctx,input);
      if(commandResult) return commandResult;
      // Only explicit local agent requests. Existing commands and secret checks take precedence.
      const agentReply = await routeTenantAgent(input.message, {
        tenantId: ctx.tenantId,
        user: ctx.user,
        admit: () => assertLegalDataAdmission(ctx.tenantId),
        dashboard: () => assertEnterpriseAccess(ctx.user, "dashboard", "dashboard"),
        maintenance: () => assertEnterpriseAccess(ctx.user, "maintenance", "inventory"),
        readiness: async () => {
          const { tenant, setupSteps } = await tenantContext(ctx.tenantId);
          return {
            tenantId: tenant.id,
            active: tenant.active,
            ready: setupSteps.filter(step => step.state === "READY" || step.state === "RECONCILED").length,
            total: setupSteps.length,
          };
        },
      });
      if (agentReply) return agentReply;
      const readinessContext = await tenantContext(ctx.tenantId);
      const [admission, consent] = await Promise.all([
        evaluateLegalDataAdmission(ctx.tenantId),
        getConsentStatus(ctx.tenantId, ctx.user.id),
      ]);
      // A configured route can make its first approved request without a prior
      // ACTIVE receipt. Availability is learned by the adapter, never invented.
      const providerReady = process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true"
        && (managedTextAiConfigured() || readinessContext.directTextProviderConfigured);

      // New personal workspaces have no commercial registration. Keep their
      // first questions local, without starting a provider or reading files.
      if (process.env.HRB_APP_SCOPE === "business" && !admission.allowed) {
        const text = input.message.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "").trim();
        let help = "";
        if (/^(?:يا )?(?:إلياس|الياس|هلا|أهلا|السلام عليكم|مرحبا|من أنت|من انت|وش تقدر تسوي)[ .!؟،]*$/u.test(text)) {
          help = "أنا إلياس، المتحدث الرسمي لمَدار الأعمال. أساعدك في تجهيز حسابك ومعرفة الخدمات المتاحة لك. يمكنك البدء بحساب فردي دون سجل تجاري.";
        } else if (/(?:حساب فردي|بدون منشأة|دون منشأة|ما عندي منشأة|تسجيل الدخول|رمز الدخول)/u.test(text)) {
          help = "اختر «حساب فردي» من صفحة الدخول إذا لم يكن لديك حساب. إذا كنت مسجّلًا، استخدم طريقة دخولك السابقة. يظهر رمز البريد عند تفعيل الإرسال، والجوال وواتساب للأعضاء العاديين الذين ربطوا أرقامهم. لا تكتب رمزك في الدردشة.";
        } else if (/(?:حفظ الصور|تعديل الصور|أرسل فيديو|إرسال الفيديو|رفع الملفات|رفع ملف|المرفقات)/u.test(text)) {
          help = "اضغط + واختر صورة أو فيديو أو ملفًا. يمكنك تعديل الصورة وحفظ نسخة على جهازك، أو المشاركة من تطبيق يدعمها. رفع الملف إلى مَدار ينتظر اعتماد المنشأة وتجهيز التخزين الخاص.";
        }
        if (help) return { status: "LOCAL_READY" as const, response: help, correlationId: null, provider: "HRB Internal" };
      }

      if (!businessScope(input.message)) {
        return {
          status: "OUT_OF_SCOPE" as const,
          response: "هذه الدردشة مخصصة لتشغيل مؤسستك واستخدام HRB فقط. اسألني عن العمليات اليومية، العملاء، المخزون، المالية، الفريق، الربط أو خطوات التهيئة الظاهرة لحسابك.",
          correlationId: null,
          provider: null,
        };
      }

      if (!admission.allowed || consent.ai_external_processing !== true || !providerReady) {
        const readySteps = readinessContext.setupSteps.filter((step) => {
          const state = String(step.state ?? "");
          return state === "READY" || state === "RECONCILED";
        }).length;
        const setup = readinessContext.setupSteps.length > 0
          ? `خطوات التجهيز المكتملة ${readySteps} من ${readinessContext.setupSteps.length}`
          : "لم تُسجل خطوات تجهيز بعد";
        const capture = readinessContext.latestCapture?.completion_percent == null
          ? "لا توجد جولة موقع مسجلة"
          : `اكتمال جولة الموقع ${Number(readinessContext.latestCapture.completion_percent)}%`;
        const configured = readinessContext.template?.template_id == null
          ? "تهيئة الخدمات لم تكتمل بعد"
          : "خدمات المؤسسة الأساسية مهيأة";
        const response = [
          `أنا إلياس. أعمل محليًا في مساحة «${readinessContext.tenant.name}».`,
          `${configured}، ${capture}.`,
          `${setup}.`,
          !admission.allowed
            ? "بوابة البيانات الحقيقية ما زالت مقفلة؛ يمكنك متابعة الاستكشاف والتجهيز الداخلي، أما إدخال/إرسال البيانات المقيدة والتحليل الخارجي فينتظر اعتماد البوابة."
            : !providerReady
              ? "قناة الذكاء الخارجي غير جاهزة حالياً؛ لذلك لم يُرسل سؤالك إلى أي مزود خارجي."
              : "المعالجة الخارجية غير مفعلة لهذا المستخدم؛ لذلك لم يُرسل سؤالك إلى أي مزود خارجي.",
          "للتنفيذ الآن استخدم الخدمات الظاهرة في واجهة مؤسستك؛ HRB يخفي الإضافات غير المفعلة أو غير المتاحة لحسابك.",
        ].join("\n");
        return {
          status: "LOCAL_READY" as const,
          response,
          correlationId: null,
          provider: "HRB Internal",
        };
      }

      await assertLegalDataAdmission(ctx.tenantId);
      await assertUserConsent(ctx.tenantId, ctx.user.id, "ai_external_processing");

      const providerHistory = withoutTenantAgentHistory(input.history);
      const joinedExternalText = [
        ...providerHistory.map((item) => item.content),
        input.message,
      ].join("\n");
      assertExternalTextAllowed(joinedExternalText, true);

      const operationalFacts = await operationsSnapshot(await assertEnterpriseAccess(ctx.user,"dashboard","dashboard"));
      const context = readinessContext;
      const serviceConfigurationState = context.template?.state == null
        ? "غير مكتمل"
        : String(context.template.state);
      const capturePercent = context.latestCapture?.completion_percent == null
        ? "لا توجد جولة"
        : `${Number(context.latestCapture.completion_percent)}%`;

      const steps = context.setupSteps
        .map((step) => `${String(step.step_code)}=${String(step.state)}`)
        .join(", ");

      const completion = await hrbChatCompletion({
        messages: [
          {
            role: "system",
            content: [
              `أنت إلياس، المتحدث الرسمي لمَدار الأعمال والمستشار التشغيلي الداخلي لمؤسسة "${context.tenant.name}" داخل منصة HRB.`,
              "مهمتك الوحيدة مساعدة المستخدم في تشغيل مؤسسته واستخدام خدمات HRB المفعلة لحسابها. لا تقترح خدمة غير مفعلة أو غير مثبتة في السياق.",
              "لا تتحول إلى دردشة عامة. إذا طُلب موضوع خارج أعمال المؤسسة أو HRB فارفضه بجملة قصيرة واطلب سؤالاً تشغيلياً.",
              "لا تخترع بيانات المؤسسة أو الأرقام أو حالة ربط لم يثبتها السياق. اكتب «غير متحقق» عندما لا توجد معلومة مؤكدة.",
              "لا تطلب كلمات مرور أو رموز OTP أو مفاتيح سرية. لا تنفذ أثراً خارجياً أو دفعاً أو إرسالاً أو نشراً.",
              "قدّم إجابة عربية عملية قصيرة تبدأ بالخطوة التالية الأكثر فائدة. لا تصف خدمة بأنها جاهزة أو متصلة إلا إذا أثبت السياق ذلك، وإذا احتاجت ربطاً وجّه المستخدم إلى مركز الربط بدلاً من صفحة فارغة.",
              ...MERCHANT_ADVISOR_POLICY,
              "حقائق تشغيلية من قاعدة البيانات بحسب صلاحياتك (UNAVAILABLE تعني غير متحقق): " + JSON.stringify(operationalFacts),
              `حالة المؤسسة: تهيئة الخدمات=${serviceConfigurationState}، اكتمال التصوير=${capturePercent}، خطوات الإعداد=${steps || "لا توجد خطوات مسجلة"}.`,
            ].join("\n"),
          },
          ...providerHistory.map((item) => ({
            role: item.role,
            content: item.content,
          })),
          { role: "user", content: input.message },
        ],
        max_tokens: 900,
        tenant_id: ctx.tenantId,
        user_id: String(ctx.user.id),
        session_id: `tenant-advisor-${ctx.user.id}`,
        agent_id: "tenant-operations-advisor",
        workflow_id: "tenant-operations-advisor",
        request_kind: "tenant_operations_advisor",
        external_processing_approved: true,
      });

      const response = completion.choices[0]?.message?.content?.trim();
      if (!response) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: "لم يصل رد موثوق من المستشار التشغيلي",
        });
      }

      await recordAuditEvent({
        userId: ctx.user.id,
        tenantId: ctx.tenantId,
        action: "tenant_operations_advisor_query",
        entityType: "tenant_advisor",
        entityId: ctx.tenantId,
        metadata: {
          provider: completion._hrb.provider_used,
          correlationId: completion._hrb.correlation_id,
          responseLength: response.length,
          messageContentStored: false,
        },
        auditStatus: "success",
      }).catch(() => undefined);

      return {
        status: "READY" as const,
        response,
        correlationId: completion._hrb.correlation_id,
        provider: "HRB AI",
      };
    }),
});
