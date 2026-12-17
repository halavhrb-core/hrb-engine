import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { listPrivateSourceBoundAgents } from "./sourceBoundAgents";

export type AgentMission = { id: string; title: string; agentId: string; scope: string; task: string; acceptance: string; preferredEngineSlot: string; sourcePaths: string[] };
export const AGENT_MISSIONS: readonly AgentMission[] = [
  {
    "id": "homepage",
    "title": "وكيل الصفحة الرئيسية",
    "agentId": "homepage",
    "scope": "الصفحة الرئيسية فقط: الخطوط والأحجام والألوان والبطاقات ومصدر الأرقام والوجهة والنتيجة.",
    "task": "احصر عناصر الرئيسية. لكل رقم مصدر وفترة وتوقيت؛ لكل زر وجهة وعملية نهائية. لا تغير أقسام الأعمال.",
    "acceptance": "كل خدمة تصل إلى نتيجة محفوظة؛ كل مؤشر له تعريف ومصدر وتفصيل.",
    "preferredEngineSlot": "local:dashboard",
    "sourcePaths": [
      "client/src/pages/Dashboard.tsx",
      "client/src/pages/admin/AdminDashboard.tsx",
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
    "preferredEngineSlot": "local:onboarding",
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
    "preferredEngineSlot": "local:advanceLedger",
    "sourcePaths": [
      "server/routers/accounting.ts",
      "server/routers/chartOfAccounts.ts",
      "client/src/pages/accounting/AccountingDashboard.tsx",
      "shared/private-work-agents.mjs"
    ]
  },
  {
    "id": "cameras",
    "title": "وكيل الكاميرات والمراقبة",
    "agentId": "cameras",
    "scope": "جهاز التسجيل والقنوات والبث والتسجيل والأحداث.",
    "task": "تحقق من قناة وصورة حديثة ومقطع مسجل وتنبيه؛ اسم الجهاز لا يثبت الاتصال.",
    "acceptance": "بث مؤرخ ومقطع وتنبيه موثق داخل HRB.",
    "preferredEngineSlot": "local:archiveEvidence",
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
    "scope": "الكاميرا والرفع والمناطق والأدوار والتغطية والقياس. / construction, capability-27",
    "task": "افحص فتح الكاميرا والتغطية والحفظ والتحليل؛ لا تستنتج قياسًا أو كمية بلا دليل.",
    "acceptance": "جولة مناطق متعددة وتقرير بمصادر وثقة وحدود قياس. / ربط معرف عنصر المخطط بالمقايسة والعقد والمستخلص ومنطقة الصورة المسجلة / التقدم البصري تقدير مقارن لا يجيز صرف المستخلص أو اعتماد الكميات",
    "preferredEngineSlot": "local:constructionSurvey",
    "sourcePaths": [
      "client/src/pages/SmartCapturePage.tsx",
      "server/routers/smartCapture.ts",
      "server/routers/smartCaptureSpatial.ts",
      "server/routers/projects.ts",
      "client/src/pages/projects/BOQ.tsx",
      "client/src/pages/projects/Contracts.tsx",
      "client/src/pages/projects/ProgressClaims.tsx",
      "shared/project-files.ts"
    ]
  },
  {
    "id": "integrations",
    "title": "وكيل التكاملات",
    "agentId": "integrations",
    "scope": "الاعتماد والتفويض والمزامنة والإيصالات.",
    "task": "ميز تحقق الهوية عن المزامنة. اختبر رسالة وإيصالًا ومنع التكرار لكل موصل.",
    "acceptance": "إيصال دخول وخروج وإعادة محاولة بلا تكرار.",
    "preferredEngineSlot": "local:syncReceipt",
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
    "preferredEngineSlot": "local:recipeCost",
    "sourcePaths": [
      "server/routers/manufacturing.ts",
      "client/src/pages/locations/Factories.tsx",
      "shared/sector-value-proof.ts"
    ]
  },
  {
    "id": "inventory",
    "title": "وكيل المخزون والمشتريات",
    "agentId": "inventory",
    "scope": "الأصناف والوحدات والاستلام والجرد والتحويل والموردون.",
    "task": "افحص حركة مخزون ومستندًا ومخزنًا ومنع السالب والتكرار.",
    "acceptance": "استلام وحركة وجرد بعزل المؤسسة.",
    "preferredEngineSlot": "local:inventoryTransfer",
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
    "preferredEngineSlot": "local:maintenanceOrder",
    "sourcePaths": [
      "server/routers/ownerMaintenance.ts",
      "client/src/pages/sectors/MaintenanceSector.tsx",
      "server/services/developmentServices.ts"
    ]
  },
  {
    "id": "hr",
    "title": "وكيل العمالة والرواتب",
    "agentId": "hr",
    "scope": "الحضور والسياسات والاستحقاقات ومسير الرواتب.",
    "task": "افحص الموظف والحضور واحتساب المستحقات وتسليم مسودة للمحاسبة.",
    "acceptance": "مسير اختبار مفسر ومعتمد دون تكرار قيد.",
    "preferredEngineSlot": "local:payroll",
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
    "preferredEngineSlot": "local:dialogReceipt",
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
    "preferredEngineSlot": "local:priceStudy",
    "sourcePaths": [
      "server/routers/decisionPulse.ts",
      "server/routers/aiBusinessServices.ts",
      "server/services/developmentServices.ts",
      "shared/ai-business-services.ts"
    ]
  },
  {
    "id": "deployment",
    "title": "وكيل الإصدارات والتشغيل",
    "agentId": "platform-maintenance",
    "scope": "المصدر والبناء والنشر والتراجع وصحة الخدمات.",
    "task": "قارن مرجع Git ونسخة البناء والخادم؛ لا تعلن النشر من اسم المجلد أو HTTP 200.",
    "acceptance": "هوية إصدار موثقة وبوابات وصحة وتراجع.",
    "preferredEngineSlot": "local:releaseCheck",
    "sourcePaths": [
      "scripts/build-smart-edge.mjs",
      "docs/operations/HRB_OPERATING_SOURCE.md",
      "AGENTS.md",
      "scripts/platform-maintenance.py",
      "config/platform-maintenance-profile.json"
    ]
  },
  {
    "id": "quality",
    "title": "وكيل المراجعة المستقلة",
    "agentId": "quality-review",
    "scope": "مراجعة النتائج وعزل المؤسسات والأخطاء وحدود التكلفة.",
    "task": "راجع أدلة الأقسام مستقلًا وارفض النجاح غير المسند. لا تنفذ إصلاح الكاتب نفسه.",
    "acceptance": "قبول أو رفض بإثبات واختبار مستقل.",
    "preferredEngineSlot": "local:review",
    "sourcePaths": [
      "server/auth/rbac.ts",
      "server/_core/privacyGate.ts",
      "server/services/operationsSnapshot.ts"
    ]
  },
  {
    "id": "coordinator",
    "title": "الوكيل المنسق",
    "agentId": "coordinator",
    "scope": "الأولوية والتبعيات ومسؤول واحد لكل مهمة. / projects, capability-28",
    "task": "وزع حسب الاختصاص؛ لا تكرر العملية؛ لا تغلق قبل المراجعة؛ أبق ملف شموخ منفصلًا.",
    "acceptance": "مهام محددة وإيصالات ومراجعة دون تضارب. / جدولة الاعتماديات حسب أولوية العمل وتوفر المورد والمسؤول، ورفض الحلقات / التوزيع على المتخصصين يتطلب اعتماد الخطة قبل التنفيذ",
    "preferredEngineSlot": "local:planProjects",
    "sourcePaths": [
      "server/routers/aiOrchestrator.ts",
      "docs/operations/TASK_LEDGER.json",
      "config/source-bound-agents.json",
      "server/routers/projects.ts",
      "scripts/hrb-coordinator.py",
      "config/orchestration-workspace.json"
    ]
  },
  {
    "id": "saudi-compliance",
    "title": "وكيل الأنظمة والامتثال السعودي",
    "agentId": "saudi-compliance",
    "scope": "saudi_compliance",
    "task": "مطابقة قائمة المتطلبات بالمعرف وإبقاء الرسوم غير المؤكدة معلقة",
    "acceptance": "مطابقة قائمة المتطلبات بالمعرف وإبقاء الرسوم غير المؤكدة معلقة / لا إرسال أو سداد حكومي من نموذج الجاهزية",
    "sourcePaths": [
      "shared/office-services.mjs",
      "shared/office-readiness.mjs",
      "shared/resident-investment-readiness.mjs"
    ],
    "preferredEngineSlot": "local:prepareOffice"
  },
  {
    "id": "logistics",
    "title": "وكيل الخدمات اللوجستية والأسطول",
    "agentId": "logistics",
    "scope": "logistics",
    "task": "اربط الشحنة برحلتها وسائقها ومركبتها وإيصال تسليم وحيد",
    "acceptance": "اربط الشحنة برحلتها وسائقها ومركبتها وإيصال تسليم وحيد / ترفض الأحداث الملتبسة ولا تستنتج الكمية من صورة",
    "sourcePaths": [
      "server/routers/shipments.ts",
      "server/routers/trips.ts",
      "server/routers/vehicles.ts"
    ],
    "preferredEngineSlot": "local:shipmentProof"
  },
  {
    "id": "logistics-dispatch",
    "title": "وكيل توزيع الرحلات اللوجستي",
    "agentId": "logistics-dispatch",
    "scope": "logistics_dispatch",
    "task": "استبعاد المسارات التي تتجاوز الحمولة أو المهلة القصوى",
    "acceptance": "استبعاد المسارات التي تتجاوز الحمولة أو المهلة القصوى / ترتيب تكلفة الطريق مع غرامة التأخير بالهللة والدقائق",
    "sourcePaths": [
      "server/routers/trips.ts",
      "server/routers/shipments.ts"
    ],
    "preferredEngineSlot": "local:routePlan"
  },
  {
    "id": "fleet-readiness",
    "title": "وكيل جاهزية الأسطول",
    "agentId": "fleet-readiness",
    "scope": "fleet_readiness",
    "task": "تمنع الصيانة المستحقة أو نقص الوقود أو تجاوز الحمولة الإسناد",
    "acceptance": "تمنع الصيانة المستحقة أو نقص الوقود أو تجاوز الحمولة الإسناد",
    "sourcePaths": [
      "server/routers/vehicles.ts",
      "server/routers/operationalAssets.ts"
    ],
    "preferredEngineSlot": "local:vehicleCheck"
  },
  {
    "id": "spare-parts",
    "title": "وكيل قطع الغيار والمخزون",
    "agentId": "spare-parts",
    "scope": "spare_parts_inventory",
    "task": "ربط كود القطعة والبديل والمورد بالمستندات ثم حساب الرصيد المتاح",
    "acceptance": "ربط كود القطعة والبديل والمورد بالمستندات ثم حساب الرصيد المتاح",
    "sourcePaths": [
      "server/routers/sectorOperations.ts",
      "server/routers/inventory.ts"
    ],
    "preferredEngineSlot": "local:partMovement"
  },
  {
    "id": "spare-parts-stock-integrity",
    "title": "وكيل دقة مخزون قطع الغيار",
    "agentId": "spare-parts-stock-integrity",
    "scope": "spare_parts_stock_integrity",
    "task": "قارن الجرد بالحركات حسب المخزن والصنف، وارفض الرصيد السالب",
    "acceptance": "قارن الجرد بالحركات حسب المخزن والصنف، وارفض الرصيد السالب",
    "sourcePaths": [
      "server/routers/sectorOperations.ts",
      "server/routers/inventory.ts"
    ],
    "preferredEngineSlot": "local:stockIntegrity"
  },
  {
    "id": "spare-parts-procurement",
    "title": "وكيل توريد قطع الغيار",
    "agentId": "spare-parts-procurement",
    "scope": "spare_parts_procurement",
    "task": "ثلاثة عروض مستقلة على الأقل من الموردين لنفس الصنف والوحدة والعملة",
    "acceptance": "ثلاثة عروض مستقلة على الأقل من الموردين لنفس الصنف والوحدة والعملة / المقارنة تشمل النقل والمهلة وسريان العرض",
    "sourcePaths": [
      "server/routers/retailPurchaseWorkflow.ts",
      "server/services/developmentServices.ts"
    ],
    "preferredEngineSlot": "local:procurement"
  },
  {
    "id": "grocery-freshness",
    "title": "وكيل صلاحية وتجديد السوبرماركت",
    "agentId": "grocery-freshness",
    "scope": "grocery_freshness",
    "task": "اعزل التالف والمنتهي والدفعات الخارجة عن حد التبريد المعطى",
    "acceptance": "اعزل التالف والمنتهي والدفعات الخارجة عن حد التبريد المعطى / احسب كمية التجديد من المتاح فقط",
    "sourcePaths": [
      "server/routers/sectorOperations.ts",
      "server/routers/retailOperationalControls.ts"
    ],
    "preferredEngineSlot": "local:freshness"
  },
  {
    "id": "manufacturing-batch-integrity",
    "title": "وكيل دقة دفعات الإنتاج",
    "agentId": "manufacturing-batch-integrity",
    "scope": "manufacturing_batch_integrity",
    "task": "طابق المدخل مع الإنتاج الجيد والمرفوض والهدر بوحدة واحدة",
    "acceptance": "طابق المدخل مع الإنتاج الجيد والمرفوض والهدر بوحدة واحدة / الجودة موثقة قبل تحويل الصالح للمخزن",
    "sourcePaths": [
      "shared/sector-value-proof.ts",
      "server/routers/manufacturing.ts"
    ],
    "preferredEngineSlot": "local:batchBalance"
  },
  {
    "id": "manufacturing-distribution",
    "title": "وكيل توزيع منتجات المصنع",
    "agentId": "manufacturing-distribution",
    "scope": "manufacturing_distribution",
    "task": "طابق حمولة المندوب بالمبيعات والمرتجع والمتبقي، والتسليم بالمقبوض",
    "acceptance": "طابق حمولة المندوب بالمبيعات والمرتجع والمتبقي، والتسليم بالمقبوض",
    "sourcePaths": [
      "server/routers/manufacturing.ts",
      "server/routers/retailClosure.ts"
    ],
    "preferredEngineSlot": "local:distribution"
  },
  {
    "id": "agriculture",
    "title": "وكيل المزارع والدورات الزراعية",
    "agentId": "agriculture",
    "scope": "agriculture",
    "task": "اربط الحقل والدورة والمدخلات وإيصال الحصاد بنفس المنشأة",
    "acceptance": "اربط الحقل والدورة والمدخلات وإيصال الحصاد بنفس المنشأة / احسب تكلفة الوحدة من كميات الحصاد المعتمدة فقط",
    "sourcePaths": [
      "server/routers/agriculture.ts",
      "server/agricultureInput.ts"
    ],
    "preferredEngineSlot": "local:farmJourney"
  },
  {
    "id": "agriculture-cycle-readiness",
    "title": "وكيل جاهزية الدورة الزراعية",
    "agentId": "agriculture-cycle-readiness",
    "scope": "agriculture_cycle_readiness",
    "task": "مصدر موعد الحصاد هو تقويم المحصول المحلي المحدد للطلب",
    "acceptance": "مصدر موعد الحصاد هو تقويم المحصول المحلي المحدد للطلب / قارن عمر الزرع بحدود الحصاد المتفق عليها",
    "sourcePaths": [
      "server/routers/agriculture.ts",
      "server/agricultureInput.ts"
    ],
    "preferredEngineSlot": "local:cropWindow"
  },
  {
    "id": "agriculture-irrigation-readiness",
    "title": "وكيل جاهزية الري والطاقة",
    "agentId": "agriculture-irrigation-readiness",
    "scope": "agriculture_irrigation_readiness",
    "task": "الفترات نصف مفتوحة، عكس ترتيبها لا يغير التداخل، والجدول الفارغ لا يتداخل",
    "acceptance": "الفترات نصف مفتوحة، عكس ترتيبها لا يغير التداخل، والجدول الفارغ لا يتداخل / الاستهلاك فرق قراءتين مرتبطتين بالمضخة والبئر",
    "sourcePaths": [
      "server/routers/agriculture.ts",
      "server/routers/evidenceOperations.ts"
    ],
    "preferredEngineSlot": "local:waterEnergy"
  },
  {
    "id": "tenant-context",
    "title": "وكيل سياق المنشأة الخاص",
    "agentId": "tenant-context",
    "scope": "tenant_private_context",
    "task": "استرجاع النص من مصدر خاص بالمنشأة المعتمدة حصرا مع تطابق البصمة والإصدار والصلاحية",
    "acceptance": "استرجاع النص من مصدر خاص بالمنشأة المعتمدة حصرا مع تطابق البصمة والإصدار والصلاحية / لا تسمح بسجل عام أو عبر بيانات وصفية فقط",
    "sourcePaths": [
      "server/routers/sourceAgent.ts",
      "server/routers/sourceStore.ts"
    ],
    "preferredEngineSlot": "local:tenantLookup"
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
