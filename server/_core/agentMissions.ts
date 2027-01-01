import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { listPrivateSourceBoundAgents, OWNER_COORDINATOR_NAME } from "./sourceBoundAgents";

export type AgentMission = { id: string; title: string; agentId: string; scope: string; task: string; acceptance: string; preferredEngineSlot: string; sourcePaths: string[] };
export const AGENT_MISSIONS: readonly AgentMission[] = [
  {
    id: "marketing-websites", title: "وكيل الاستضافة وبناء المواقع التسويقية", agentId: "showcase-hosting",
    scope: "كتالوج الخدمات المكتبية وصفحات العروض العامة", task: "تهيئة أربعين خدمة دون مدخلات شخصية أو مرفقات",
    acceptance: "تطابق معرّفات الكتالوج مع الصفحات والتحقق من منع المرفقات", preferredEngineSlot: "showcase",
    sourcePaths: ["shared/office-services.mjs"]
  },
  {
    id: "social-media", title: "وكيل النشر والسوشل ميديا والإعلانات", agentId: "showcase-publishing",
    scope: "عروض عامة معتمدة", task: "تجهيز محتوى العرض دون سجلات العملاء",
    acceptance: "الاقتصار على مادة عامة مصرح بها", preferredEngineSlot: "showcase",
    sourcePaths: ["shared/office-services.mjs"]
  },
  {
    "id": "homepage",
    "title": "وكيل الصفحة الرئيسية",
    "agentId": "homepage",
    "scope": "الصفحة الرئيسية فقط: الخطوط والأحجام والألوان والبطاقات ومصدر الأرقام والوجهة والنتيجة.",
    "task": "احصر عناصر الرئيسية. لكل رقم مصدر وفترة وتوقيت؛ لكل زر وجهة وعملية نهائية. لا تغير أقسام الأعمال.",
    "acceptance": "كل خدمة تصل إلى نتيجة محفوظة؛ كل مؤشر له تعريف ومصدر وتفصيل.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "client/src/index.css"
    ]
  },
  {
    "id": "onboarding",
    "title": "وكيل التسجيل والاشتراك",
    "agentId": "customer-onboarding",
    "scope": "الدخول وإنشاء المؤسسة والنشاط والحزمة والصلاحيات.",
    "task": "افحص رحلة مؤسسة جديدة حتى أول عملية، وافصل المالك والعميل والموظف.",
    "acceptance": "مؤسسة اختبار تصل لأول عملية بلا حلقة تحويل.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "client/src/pages/LoginPage.tsx",
      "server/routers/businessOnboarding.ts",
      "server/routers/modules.ts"
    ]
  },
  {
    "id": "accounting",
    "title": "وكيل المحاسبة",
    "agentId": "accounting",
    "scope": "القيود والفواتير والتحصيل والتسويات والتكلفة.",
    "task": "اربط العملية بمستند وقيد متوازن وتقرير؛ اقترح تصحيحًا دون ترحيل مالي تلقائي.",
    "acceptance": "فاتورة اختبار مع قيد متوازن وتقرير مطابق.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/accounting.ts",
      "server/routers/chartOfAccounts.ts",
      "client/src/pages/accounting/AccountingDashboard.tsx"
    ]
  },
  {
    "id": "cameras",
    "title": "وكيل الكاميرات والمراقبة",
    "agentId": "cameras",
    "scope": "جهاز التسجيل والقنوات والبث والتسجيل والأحداث.",
    "task": "تحقق من قناة وصورة حديثة ومقطع مسجل وتنبيه؛ اسم الجهاز لا يثبت الاتصال.",
    "acceptance": "بث مؤرخ ومقطع وتنبيه موثق داخل HRB.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "client/src/pages/monitoring/Cameras.tsx",
      "server/routers/siteOperations.ts",
      "server/routers/retailVisualControl.ts"
    ]
  },
  {
    "id": "smart-capture",
    "title": "وكيل المسح الذكي",
    "agentId": "smart-capture",
    "scope": "الكاميرا والرفع والمناطق والأدوار والتغطية والقياس.",
    "task": "افحص فتح الكاميرا والتغطية والحفظ والتحليل؛ لا تستنتج قياسًا أو كمية بلا دليل.",
    "acceptance": "جولة مناطق متعددة وتقرير بمصادر وثقة وحدود قياس.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "client/src/pages/SmartCapturePage.tsx",
      "server/routers/smartCapture.ts",
      "server/routers/smartCaptureSpatial.ts"
    ]
  },
  {
    "id": "integrations",
    "title": "وكيل التكاملات",
    "agentId": "integrations",
    "scope": "الاعتماد والتفويض والمزامنة والإيصالات.",
    "task": "ميز تحقق الهوية عن المزامنة. اختبر رسالة وإيصالًا ومنع التكرار لكل موصل.",
    "acceptance": "إيصال دخول وخروج وإعادة محاولة بلا تكرار.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/integrations.ts",
      "server/routers/msOAuth.ts",
      "server/routers/retailConnectorContracts.ts"
    ]
  },
  {
    "id": "manufacturing",
    "title": "وكيل التصنيع",
    "agentId": "manufacturing",
    "scope": "الوصفات والدفعات والاستهلاك والهدر والتكلفة.",
    "task": "افحص وصفة ودفعة ومواد مستهلكة ومنتج وتكلفة؛ لا تعدل مخزونًا حقيقيًا أثناء الفحص.",
    "acceptance": "دفعة اختبار توازن المواد والإنتاج والتكلفة.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/manufacturing.ts",
      "client/src/pages/locations/Factories.tsx"
    ]
  },
  {
    "id": "inventory",
    "title": "وكيل المخزون والمشتريات",
    "agentId": "inventory",
    "scope": "الأصناف والوحدات والاستلام والجرد والتحويل والموردون.",
    "task": "افحص حركة مخزون ومستندًا ومخزنًا ومنع السالب والتكرار.",
    "acceptance": "استلام وحركة وجرد بعزل المؤسسة.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/inventory.ts",
      "server/routers/retailPurchaseWorkflow.ts",
      "client/src/pages/inventory/InventoryItems.tsx"
    ]
  },
  {
    "id": "maintenance",
    "title": "وكيل الصيانة",
    "agentId": "preventive-maintenance",
    "scope": "الوقائية وأوامر العمل والتنبؤ من بيانات الأعطال.",
    "task": "افصل الوقائية عن التنبؤية؛ التنبؤ يحتاج حساسات وتاريخ أعطال وقياس خطأ.",
    "acceptance": "دورة أمر عمل مثبتة وتنبؤ مقاس عند وجود البيانات.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/ownerMaintenance.ts",
      "client/src/pages/sectors/MaintenanceSector.tsx"
    ]
  },
  {
    "id": "hr",
    "title": "وكيل العمالة والرواتب",
    "agentId": "hr",
    "scope": "الحضور والسياسات والاستحقاقات ومسير الرواتب.",
    "task": "افحص الموظف والحضور واحتساب المستحقات وتسليم مسودة للمحاسبة.",
    "acceptance": "مسير اختبار مفسر ومعتمد دون تكرار قيد.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/hr.ts",
      "client/src/pages/hr/Payroll.tsx"
    ]
  },
  {
    "id": "ai-automation",
    "title": "وكيل المحادثة والأتمتة",
    "agentId": "ai-automation",
    "scope": "السياق والمحادثة والنماذج وn8n والصفوف والإيصالات.",
    "task": "اختبر سياقًا متعدد الأدوار وردًا حقيقيًا؛ لا تدعي التنفيذ بلا إيصال. لا ترسل بيانات حقيقية في اختبار الاتصال.",
    "acceptance": "طلب وسياق وجواب وحفظ وعرض؛ تنفيذ معتمد بإيصال.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/_core/aiProviderAdapter.ts",
      "server/routers/tenantAdvisor.ts",
      "server/routers/ownerExecutionBridge.ts"
    ]
  },
  {
    "id": "suggestions",
    "title": "وكيل الاقتراحات والنمو",
    "agentId": "market-research",
    "scope": "تحسينات مرتبة بالدليل والأثر والتكلفة.",
    "task": "اقترح من المصادر الموثقة؛ ميز المتوقع والمقاس؛ لا تشتر أو تنشر أو ترسل.",
    "acceptance": "اقتراح مسند وخط أساس وقياس أثر لاحق.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "server/routers/decisionPulse.ts",
      "server/routers/aiBusinessServices.ts",
      "server/services/developmentServices.ts"
    ]
  },
  {
    "id": "deployment",
    "title": "وكيل الإصدارات والتشغيل",
    "agentId": "platform-maintenance",
    "scope": "المصدر والبناء والنشر والتراجع وصحة الخدمات.",
    "task": "قارن مرجع Git ونسخة البناء والخادم؛ لا تعلن النشر من اسم المجلد أو HTTP 200.",
    "acceptance": "هوية إصدار موثقة وبوابات وصحة وتراجع.",
    "preferredEngineSlot": "gemini-flash-1",
    "sourcePaths": [
      "scripts/build-smart-edge.mjs",
      "docs/operations/HRB_OPERATING_SOURCE.md",
      "AGENTS.md"
    ]
  },
  {
    "id": "quality",
    "title": "وكيل المراجعة المستقلة",
    "agentId": "quality-review",
    "scope": "مراجعة النتائج وعزل المؤسسات والأخطاء وحدود التكلفة.",
    "task": "راجع أدلة الأقسام مستقلًا وارفض النجاح غير المسند. لا تنفذ إصلاح الكاتب نفسه.",
    "acceptance": "قبول أو رفض بإثبات واختبار مستقل.",
    "preferredEngineSlot": "gemini-flash-2",
    "sourcePaths": [
      "server/auth/rbac.ts",
      "server/_core/privacyGate.ts",
      "server/services/operationsSnapshot.ts"
    ]
  },
  {
    "id": "coordinator",
    "title": OWNER_COORDINATOR_NAME,
    "agentId": "coordinator",
    "scope": "إلياس وحده يتفاوض مع المالك ويجمع ردود المختصين في جواب واحد.",
    "task": "رتّب الأولويات والتبعيات وعيّن مسؤولًا واحدًا لكل مهمة ضمن صلاحياته. امنع التكرار وراجع الأدلة قبل الإغلاق وأبق ملف شموخ منفصلًا.",
    "acceptance": "عرض موحّد للمالك يميّز المنجز بدليله عن المتعذر وما ينتظر اعتماده. لا تُعدّ الإحالة موافقة على التنفيذ.",
    "preferredEngineSlot": "chatgpt-coordinator",
    "sourcePaths": [
      "server/routers/aiOrchestrator.ts",
      "docs/operations/TASK_LEDGER.json",
      "config/source-bound-agents.json"
    ]
  }
];

export function missionCatalog() {
  const registered = new Set(listPrivateSourceBoundAgents().map(agent => agent.id));
  return AGENT_MISSIONS.map(mission => ({
    ...mission,
    sourceAgentRegistered: registered.has(mission.agentId),
    executionMode: "SOURCE_AUDIT_ONLY" as const,
    modelBinding: "UNVERIFIED" as const,
    scheduling: "NOT_STARTED" as const,
  }));
}

/** Fixed repository source allowlist only. Never reads env, credentials, or business rows. */
export function runMissionSourceAudit(missionId: string) {
  const mission = AGENT_MISSIONS.find(item => item.id === missionId);
  if (!mission) throw new Error("MISSION_NOT_FOUND");
  const root = fs.realpathSync(process.cwd());
  const evidence = mission.sourcePaths.map(relativePath => {
    const absolute = path.resolve(root, relativePath);
    if (!absolute.startsWith(root + path.sep)) throw new Error("MISSION_SOURCE_OUTSIDE_REPOSITORY");
    if (!fs.existsSync(absolute)) return { path: relativePath, status: "MISSING" as const, sha256: null, bytes: 0 };
    const resolved = fs.realpathSync(absolute);
    if (!resolved.startsWith(root + path.sep)) throw new Error("MISSION_SOURCE_OUTSIDE_REPOSITORY");
    const bytes = fs.readFileSync(resolved);
    return { path: relativePath, status: "PRESENT" as const, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
  });
  return {
    runId: randomUUID(),
    checkedAt: new Date().toISOString(),
    missionId: mission.id,
    agentId: mission.agentId,
    status: evidence.some(item => item.status === "MISSING") ? "BLOCKED_MISSING_SOURCE" as const : "SOURCE_AUDITED" as const,
    executionMode: "SOURCE_AUDIT_ONLY" as const,
    modelBinding: "UNVERIFIED" as const,
    scheduling: "NOT_STARTED" as const,
    externalCalls: 0,
    businessWrites: 0,
    evidence,
    task: mission.task,
    acceptance: mission.acceptance,
    nextStep: "اختبار محرك فعلي عبر n8n ثم اختبار نتيجة المهمة حسب معيار القبول؛ فحص المصدر لا يثبت جاهزية الخدمة.",
  };
}

// The business console can request one bounded snapshot for its own fixed set
// of source checks. Never derive paths or allowed missions from a request.
const businessIds = new Set([
  "homepage", "onboarding", "accounting", "cameras", "smart-capture",
  "integrations", "manufacturing", "inventory", "maintenance", "hr",
  "ai-automation", "suggestions", "deployment", "quality", "coordinator",
]);

export function auditBusinessSources() {
  if (process.env.HRB_APP_SCOPE !== "business") throw new Error("BUSINESS_SCOPE_REQUIRED");
  const selected = missionCatalog().filter(mission => businessIds.has(mission.id));
  if (selected.length !== businessIds.size || new Set(selected.map(m => m.id)).size !== businessIds.size ||
      selected.some(m => !m.sourceAgentRegistered || /^(?:office|showcase|agriculture)(?:-|$)/.test(m.agentId))) {
    throw new Error("BUSINESS_CATALOG_MISMATCH");
  }
  return { scope: "business" as const, receipts: selected.map(mission => runMissionSourceAudit(mission.id)) };
}
