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
import { getProviderState, hrbChatCompletion } from "../_core/aiProviderAdapter";
import { router, tenantProcedure } from "../_core/trpc";

const historyMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1600),
});

const askSchema = z.object({
  message: z.string().trim().min(1).max(1800),
  history: z.array(historyMessage).max(8).default([]),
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
  return configured("HRB_N8N_AI_ROUTER_URL")
    || (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true" && configured("OPENAI_API_KEY"));
}

function businessScope(text: string): boolean {
  const normalized = text.trim().toLocaleLowerCase("ar");
  if (!normalized) return false;

  const greetings = [
    "السلام", "مرحبا", "هلا", "صباح", "مساء", "من أنت", "ماذا تستطيع",
    "وش تقدر", "ساعدني", "ابدأ", "الخطوة التالية",
  ];
  if (greetings.some((term) => normalized.includes(term))) return true;

  const terms = [
    "مصنع", "مؤسسة", "شركة", "بخور", "انتاج", "إنتاج", "تشغيل", "ادارة", "إدارة",
    "مخزون", "مستودع", "مادة", "مواد", "خام", "عبوة", "تعبئة", "جودة", "صيانة",
    "آلة", "الات", "آلات", "معدات", "موظف", "عامل", "عمال", "دوام", "راتب", "موارد",
    "مورد", "توريد", "شراء", "مشتريات", "عميل", "عملاء", "بيع", "مبيعات", "تسويق",
    "فاتورة", "محاسبة", "تكلفة", "ربح", "سعر", "ضريبة", "زاتكا", "نقد", "ميزانية",
    "كاميرا", "كاميرات", "تصوير", "موقع", "سلامة", "حريق", "مخرج", "شبكة", "راوتر",
    "ترخيص", "سجل", "امتثال", "مهمة", "طلب", "تقرير", "تنبيه", "ربط", "تكامل",
    "hrb", "inventory", "factory", "warehouse", "accounting", "camera", "sales",
  ];
  return terms.some((term) => normalized.includes(term));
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
      SELECT connection_status
      FROM ai_providers
      WHERE tenant_id = ${tenantId}
        AND provider_type = 'openai'
        AND is_active = true
        AND api_key_encrypted IS NOT NULL
      ORDER BY is_default DESC, id ASC
      LIMIT 1
    `);
    const row = result.rows[0] as { connection_status?: unknown } | undefined;
    directTextProviderState = String(row?.connection_status ?? "NOT_CONFIGURED");
    directVisionProvider = directTextProviderState === "ACTIVE";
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
    directTextProviderState,
  };
}

function activityLabel(templateId: string | null): string {
  const labels: Record<string, string> = {
    SUPERMARKET_GROCERY: "تجارة التجزئة والمواد الغذائية",
    SPARE_PARTS: "قطع الغيار",
    RESTAURANT_BUFFET: "المطاعم والضيافة",
    WORKSHOP: "الورش والصيانة",
    LOGISTICS: "النقل واللوجستيات",
    GENERAL_TRADING: "التجارة العامة",
    SERVICES_OFFICE: "الخدمات المكتبية",
    FACTORY: "التصنيع",
    FARM_AGRICULTURE: "الزراعة",
    MULTI_BRANCH_COMPANY: "شركة متعددة الفروع",
  };
  return templateId ? labels[templateId] ?? "نشاط المؤسسة" : "غير محدد";
}

function operationEntry(templateId: string | null): { path: string; label: string } {
  switch (templateId) {
    case "SUPERMARKET_GROCERY":
    case "RESTAURANT_BUFFET":
      return { path: "/retail", label: "فتح تشغيل النشاط" };
    case "SPARE_PARTS":
      return { path: "/inventory/spare-parts", label: "فتح المخزون" };
    case "WORKSHOP":
      return { path: "/sectors/maintenance", label: "فتح الصيانة" };
    case "LOGISTICS":
      return { path: "/logistics/shipments", label: "فتح التشغيل اللوجستي" };
    case "GENERAL_TRADING":
    case "SERVICES_OFFICE":
      return { path: "/crm", label: "فتح أعمال العملاء" };
    case "FACTORY":
      return { path: "/sectors/manufacturing", label: "فتح الإنتاج" };
    case "FARM_AGRICULTURE":
      return { path: "/sectors/agriculture", label: "فتح تشغيل الزراعة" };
    case "MULTI_BRANCH_COMPANY":
      return { path: "/locations", label: "فتح إدارة الفروع" };
    default:
      return { path: "/setup/template", label: "اختيار النشاط" };
  }
}

function smartCaptureRelevant(templateId: string | null): boolean {
  return new Set([
    "SUPERMARKET_GROCERY",
    "RESTAURANT_BUFFET",
    "WORKSHOP",
    "FACTORY",
    "FARM_AGRICULTURE",
    "MULTI_BRANCH_COMPANY",
  ]).has(templateId ?? "");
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
      code: "SELECT_SECTOR_TEMPLATE",
      priority: "high",
      title: "حدد نوع نشاط المؤسسة",
      detail: "اختر نشاط مؤسستك ليعرض HRB الخدمات المرتبطة به فقط دون إظهار قطاعات أو وظائف لا تحتاجها.",
      actionPath: "/setup/template",
      actionLabel: "اختيار النشاط",
    });
  } else if (input.templateState !== "APPLIED") {
    guidance.push({
      code: "APPLY_SECTOR_TEMPLATE",
      priority: input.admissionAllowed ? "high" : "normal",
      title: "خطة النشاط محفوظة وتنتظر التطبيق",
      detail: input.admissionAllowed
        ? "طبّق خطة النشاط حتى تظهر خدمات المؤسسة المناسبة تلقائياً."
        : "يبقى القالب محفوظاً الآن، وسيصبح تطبيقه متاحاً بعد اكتمال بوابة البيانات الحقيقية.",
      actionPath: input.admissionAllowed ? "/setup/template" : null,
      actionLabel: input.admissionAllowed ? "مراجعة خطة النشاط" : null,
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
        detail: "تظهر هذه الخطوة لأن نشاط المؤسسة يستفيد من توثيق الموقع. لا تُعتبر النتيجة مكتملة قبل اكتمال التغطية والتحليل المعتمد.",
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
      code: "ACTIVITY_SETUP_PROGRESS",
      priority: "normal",
      title: "تابع تجهيز نشاط المؤسسة",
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
      detail: "ابدأ من خدمة النشاط الأساسية، ثم اربط فقط المصادر التي تحتاجها المؤسسة. لا يعرض HRB خدمة غير مرتبطة بنشاطك.",
      actionPath: entry.path,
      actionLabel: entry.label,
    });
  }

  return guidance;
}

export const tenantAdvisorRouter = router({
  status: tenantProcedure.query(async ({ ctx }) => {
    const context = await tenantContext(ctx.tenantId);
    const [admission, consent] = await Promise.all([
      evaluateLegalDataAdmission(ctx.tenantId),
      getConsentStatus(ctx.tenantId, ctx.user.id),
    ]);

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
    const textAiConfigured = managedTextAiConfigured() || context.directTextProviderState !== "NOT_CONFIGURED";
    const n8nRuntimeState = getProviderState("n8n");
    const textAiReady = context.directTextProviderState === "ACTIVE" || n8nRuntimeState === "ACTIVE";
    const visionReady = context.directVisionProvider
      || (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true" && configured("OPENAI_API_KEY"));

    const setupSteps = context.setupSteps.map((step) => ({
      step: String(step.step_code ?? ""),
      state: String(step.state ?? "NOT_STARTED"),
    }));

    return {
      tenant: context.tenant,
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
        canUseAdvisor: admission.allowed && consent.ai_external_processing === true && textAiReady,
      },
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
      const readinessContext = await tenantContext(ctx.tenantId);
      const [admission, consent] = await Promise.all([
        evaluateLegalDataAdmission(ctx.tenantId),
        getConsentStatus(ctx.tenantId, ctx.user.id),
      ]);
      const providerReady = readinessContext.directTextProviderState === "ACTIVE"
        || getProviderState("n8n") === "ACTIVE";

      if (!businessScope(input.message)) {
        return {
          status: "OUT_OF_SCOPE" as const,
          response: "هذه الدردشة مخصصة لتشغيل مؤسستك واستخدام HRB فقط. اسألني عن نشاطك، العمليات اليومية، العملاء، المخزون، المالية، الفريق، الربط أو خطوات التهيئة الظاهرة لحسابك.",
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
        const templateId = readinessContext.template?.template_id == null
          ? null
          : String(readinessContext.template.template_id);
        const template = templateId
          ? `النشاط: ${activityLabel(templateId)}`
          : "النشاط غير محدد";
        const response = [
          `الوضع الداخلي لـ HRB يعمل لمؤسسة ${readinessContext.tenant.name}.`,
          `${template}، ${capture}.`,
          `${setup}.`,
          !admission.allowed
            ? "بوابة البيانات الحقيقية ما زالت مقفلة؛ يمكنك متابعة الاستكشاف والتجهيز الداخلي، أما إدخال/إرسال البيانات المقيدة والتحليل الخارجي فينتظر اعتماد البوابة."
            : !providerReady
              ? "قناة الذكاء الخارجي غير جاهزة حالياً؛ لذلك لم يُرسل سؤالك إلى أي مزود خارجي."
              : "المعالجة الخارجية غير مفعلة لهذا المستخدم؛ لذلك لم يُرسل سؤالك إلى أي مزود خارجي.",
          "للتنفيذ الآن استخدم الخدمات الظاهرة في واجهة مؤسستك؛ HRB يخفي الخدمات غير المرتبطة بالنشاط أو غير المتاحة لحسابك.",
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

      const joinedExternalText = [
        ...input.history.map((item) => item.content),
        input.message,
      ].join("\n");
      assertExternalTextAllowed(joinedExternalText, true);

      const operationalFacts = await operationsSnapshot(await assertEnterpriseAccess(ctx.user,"dashboard","dashboard"));
      const context = readinessContext;
      const templateId = context.template?.template_id == null
        ? "غير محدد"
        : String(context.template.template_id);
      const templateState = context.template?.state == null
        ? "غير محدد"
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
              `أنت المستشار التشغيلي الداخلي لمؤسسة "${context.tenant.name}" داخل منصة HRB.`,
              "مهمتك الوحيدة مساعدة المستخدم في تشغيل مؤسسته واستخدام خدمات HRB المفعلة لنشاطها. لا تقترح قطاعاً أو خدمة لا يثبت السياق أنها تخص المؤسسة.",
              "لا تتحول إلى دردشة عامة. إذا طُلب موضوع خارج أعمال المؤسسة أو HRB فارفضه بجملة قصيرة واطلب سؤالاً تشغيلياً.",
              "لا تخترع بيانات المؤسسة أو الأرقام أو حالة ربط لم يثبتها السياق. اكتب «غير متحقق» عندما لا توجد معلومة مؤكدة.",
              "لا تطلب كلمات مرور أو رموز OTP أو مفاتيح سرية. لا تنفذ أثراً خارجياً أو دفعاً أو إرسالاً أو نشراً.",
              "قدّم إجابة عربية عملية قصيرة تبدأ بالخطوة التالية الأكثر فائدة. لا تصف خدمة بأنها جاهزة أو متصلة إلا إذا أثبت السياق ذلك، وإذا احتاجت ربطاً وجّه المستخدم إلى مركز الربط بدلاً من صفحة فارغة.",
              "حقائق تشغيلية من قاعدة البيانات بحسب صلاحياتك (UNAVAILABLE تعني غير متحقق): " + JSON.stringify(operationalFacts),
              `حالة المؤسسة: القالب=${templateId}، حالة القالب=${templateState}، اكتمال التصوير=${capturePercent}، خطوات الإعداد=${steps || "لا توجد خطوات مسجلة"}.`,
            ].join("\n"),
          },
          ...input.history.map((item) => ({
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
