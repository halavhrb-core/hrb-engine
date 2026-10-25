export const SECTOR_GUIDANCE_IDS = [
  "GROCERY_RETAIL",
  "PARTS_WORKSHOP",
  "EXISTING_ECOMMERCE",
] as const;

export type SectorGuidanceId = (typeof SECTOR_GUIDANCE_IDS)[number];

export const GUIDANCE_PROGRESS_LEVELS = [
  "SIMULATION",
  "DAILY_OPERATION",
  "AUTHORIZED_INTEGRATION",
  "DELEGATED_AUTOMATION",
] as const;

export const GUIDANCE_STOP_REASONS = [
  "USER_EXIT",
  "MISSING_INPUT",
  "PERMISSION_BLOCKED",
  "UNAVAILABLE_FEATURE",
  "TECHNICAL_ERROR",
] as const;

export const GUIDANCE_ERROR_CODES = [
  "INVALID_SCAN",
  "INVALID_INPUT",
  "CAMERA_UNAVAILABLE",
  "SAVE_FAILED",
  "PERMISSION_DENIED",
  "CONNECTION_INTERRUPTED",
] as const;

export const GUIDANCE_ATTEMPT_FILTERS = ["ALL", "STARTED", "COMPLETED", "ABANDONED"] as const;

export type GuidanceProgressLevel = (typeof GUIDANCE_PROGRESS_LEVELS)[number];
export type GuidanceStopReason = (typeof GUIDANCE_STOP_REASONS)[number];
export type GuidanceErrorCode = (typeof GUIDANCE_ERROR_CODES)[number];
export type GuidanceAttemptFilter = (typeof GUIDANCE_ATTEMPT_FILTERS)[number];

export type SectorGuidanceListWindow = {
  limit: number;
  filterState?: GuidanceAttemptFilter;
  snapshotAt?: string;
  beforeUpdatedAt?: string;
  beforeAttemptId?: string;
};

export type SectorGuidance = {
  id: SectorGuidanceId;
  sourceKind: "BUSINESS_ACTIVITY" | "CHANNEL_OVERLAY";
  sourceActivityIds: readonly string[];
  titleAr: string;
  problemAr: string;
  messageAr: string;
  cta: { labelAr: string; path: string };
  exampleFlowAr: readonly string[];
  firstTask: {
    code: string;
    titleAr: string;
    path: string;
    successEvidenceAr: string;
  };
  explainerVideo: {
    status: "BRIEF_ONLY";
    briefAr: string;
    assetRef: null;
  };
  progression: readonly {
    level: GuidanceProgressLevel;
    labelAr: string;
    gateAr: string;
  }[];
};

const PROGRESSION = [
  {
    level: "SIMULATION",
    labelAr: "جرّب",
    gateAr: "بيانات اصطناعية وإيصال محاكاة واضح بلا أثر تجاري.",
  },
  {
    level: "DAILY_OPERATION",
    labelAr: "شغّل",
    gateAr: "إتمام المهمة الأولى وحفظها وقراءتها بعد الاستئناف داخل المؤسسة.",
  },
  {
    level: "AUTHORIZED_INTEGRATION",
    labelAr: "اربط",
    gateAr: "تفويض المالك وهوية الموصل وإيصال اتصال واختبار منع التكرار.",
  },
  {
    level: "DELEGATED_AUTOMATION",
    labelAr: "أتمت",
    gateAr: "موافقة صريحة وحدود تكلفة وصلاحية وإيقاف وسجل نتائج قابل للقراءة.",
  },
] as const satisfies readonly SectorGuidance["progression"];

export const SECTOR_GUIDANCE: Readonly<Record<SectorGuidanceId, SectorGuidance>> = {
  GROCERY_RETAIL: {
    id: "GROCERY_RETAIL",
    sourceKind: "BUSINESS_ACTIVITY",
    sourceActivityIds: ["SUPERMARKET_GROCERY"],
    titleAr: "البقالة والتجزئة",
    problemAr: "تشتت الصنف والسلة وحالة إعادة الطلب بين الكاشير والمخزون.",
    messageAr: "ابدأ بصنف واحد، راجع نتيجته، ثم اعرف ما يحتاج إعادة طلب دون إدخال مزدوج.",
    cta: { labelAr: "ابدأ تجربة الصنف", path: "/retail/pos" },
    exampleFlowAr: [
      "امسح صنفاً أو اختره من القائمة.",
      "أنشئ سلة محاكاة واقرأ نتيجتها بوضوح.",
      "راجع تنبيه المخزون قبل أي طلب شراء فعلي.",
    ],
    firstTask: {
      code: "GROCERY_SCAN_TO_REORDER",
      titleAr: "صنف واحد من المسح إلى مراجعة إعادة الطلب",
      path: "/retail/pos",
      successEvidenceAr: "صنف معروف وسلة محاكاة محفوظة وقراءة راجعة بلا خصم أو حركة مكررة.",
    },
    explainerVideo: {
      status: "BRIEF_ONLY",
      briefAr: "شرح قصير لصنف وعرض أسبوعي ببيانات وصور مأذونة من التاجر، ثم مراجعة قبل التصدير.",
      assetRef: null,
    },
    progression: PROGRESSION,
  },
  PARTS_WORKSHOP: {
    id: "PARTS_WORKSHOP",
    sourceKind: "BUSINESS_ACTIVITY",
    sourceActivityIds: ["SPARE_PARTS", "WORKSHOP"],
    titleAr: "قطع الغيار والورش",
    problemAr: "صعوبة ربط رقم القطعة والتوافق والكمية بطلب الخدمة دون حجز أو صرف خاطئ.",
    messageAr: "ابحث برقم القطعة أولاً، تحقق من التوافق والكمية، ثم جهز مسودة الخدمة للمراجعة.",
    cta: { labelAr: "ابحث عن قطعة", path: "/inventory/spare-parts" },
    exampleFlowAr: [
      "ابحث برقم SKU أو رقم القطعة الأصلي.",
      "راجع توافق المركبة والكمية دون تغيير المخزون.",
      "انتقل إلى مسودة أمر الخدمة بعد تأكيد القطعة.",
    ],
    firstTask: {
      code: "PARTS_SEARCH_TO_SERVICE_DRAFT",
      titleAr: "البحث عن قطعة ثم تجهيز مسودة خدمة",
      path: "/inventory/spare-parts",
      successEvidenceAr: "نتيجة بحث مقيدة بالمؤسسة مع قطعة واحدة مؤكدة ومسودة خدمة بلا صرف مخزون تلقائي.",
    },
    explainerVideo: {
      status: "BRIEF_ONLY",
      briefAr: "شرح قطعة أو خدمة يوضح رقمها وتوافقها وخطوة طلبها، باستخدام أصول مأذونة فقط.",
      assetRef: null,
    },
    progression: PROGRESSION,
  },
  EXISTING_ECOMMERCE: {
    id: "EXISTING_ECOMMERCE",
    sourceKind: "CHANNEL_OVERLAY",
    sourceActivityIds: ["SUPERMARKET_GROCERY", "SPARE_PARTS", "GENERAL_TRADING"],
    titleAr: "المتجر الإلكتروني القائم",
    problemAr: "تكرار إدخال بيانات المنتج والمحتوى دون إثبات ربط المتجر أو حقوق الأصول.",
    messageAr: "استخدم بيانات منتج مأذونة لصنع مسودة محتوى قابلة للمراجعة، وأبق متجرك الحالي كما هو.",
    cta: { labelAr: "ابدأ مسودة محتوى المنتج", path: "/sectors/ai" },
    exampleFlowAr: [
      "اختر بيانات وصور المنتج المأذونة.",
      "جهز نصاً عربياً ومشاهد ثم ملف فيديو قابلاً للمراجعة.",
      "صدّر بعد موافقة المالك؛ النشر أو ربط سلة وزد خطوة مستقلة مأذونة.",
    ],
    firstTask: {
      code: "ECOMMERCE_PRODUCT_TO_VIDEO_DRAFT",
      titleAr: "بيانات منتج إلى مسودة فيديو للمراجعة",
      path: "/sectors/ai",
      successEvidenceAr: "مسودة محفوظة مرتبطة ببيانات وأصول مأذونة؛ لا تُعد فيديو منجزاً قبل وجود ملف قابل للتشغيل.",
    },
    explainerVideo: {
      status: "BRIEF_ONLY",
      briefAr: "فيديو منتج بهوية المتجر ورابطه الصحيح، من البيانات والصور المأذونة إلى المراجعة والتصدير.",
      assetRef: null,
    },
    progression: PROGRESSION,
  },
};

export function sectorGuidance(id: SectorGuidanceId): SectorGuidance {
  return SECTOR_GUIDANCE[id];
}

export function sectorGuidanceCatalog(): readonly SectorGuidance[] {
  return SECTOR_GUIDANCE_IDS.map(id => SECTOR_GUIDANCE[id]);
}

export function assertGuidanceTask(id: SectorGuidanceId, taskCode: string): void {
  if (SECTOR_GUIDANCE[id].firstTask.code !== taskCode) {
    throw new Error("SECTOR_GUIDANCE_TASK_MISMATCH");
  }
}

export function normalizeSectorGuidanceListWindow(input: SectorGuidanceListWindow) {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 20) {
    throw new Error("SECTOR_GUIDANCE_LIST_LIMIT_INVALID");
  }
  const hasUpdatedAt = input.beforeUpdatedAt !== undefined;
  const hasAttemptId = input.beforeAttemptId !== undefined;
  const hasSnapshot = input.snapshotAt !== undefined;
  if (hasUpdatedAt !== hasAttemptId) throw new Error("SECTOR_GUIDANCE_LIST_CURSOR_INCOMPLETE");
  if (hasSnapshot !== hasUpdatedAt) throw new Error("SECTOR_GUIDANCE_LIST_SNAPSHOT_INCOMPLETE");
  const filterState = input.filterState ?? "ALL";
  if (!GUIDANCE_ATTEMPT_FILTERS.includes(filterState)) throw new Error("SECTOR_GUIDANCE_LIST_FILTER_INVALID");
  if (!hasUpdatedAt) return { limit: input.limit, filterState };

  const parsed = new Date(input.beforeUpdatedAt!);
  const snapshot = new Date(input.snapshotAt!);
  if (!Number.isFinite(parsed.getTime())) throw new Error("SECTOR_GUIDANCE_LIST_CURSOR_TIME_INVALID");
  if (!Number.isFinite(snapshot.getTime())) throw new Error("SECTOR_GUIDANCE_LIST_SNAPSHOT_TIME_INVALID");
  if (parsed.getTime() > snapshot.getTime()) throw new Error("SECTOR_GUIDANCE_LIST_CURSOR_AFTER_SNAPSHOT");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.beforeAttemptId!)) {
    throw new Error("SECTOR_GUIDANCE_LIST_CURSOR_ATTEMPT_INVALID");
  }
  return {
    limit: input.limit,
    filterState,
    snapshotAt: snapshot.toISOString(),
    beforeUpdatedAt: parsed.toISOString(),
    beforeAttemptId: input.beforeAttemptId!,
  };
}

export function guidanceAttemptMetrics(input: {
  state: "STARTED" | "COMPLETED" | "ABANDONED";
  startedAt: string | Date;
  completedAt: string | Date | null;
  errorCount: number;
  resumeCount: number;
}) {
  const startedMs = new Date(input.startedAt).getTime();
  const completedMs = input.completedAt ? new Date(input.completedAt).getTime() : null;
  const durationMs = completedMs === null ? null : Math.max(0, completedMs - startedMs);
  return {
    completed: input.state === "COMPLETED",
    abandoned: input.state === "ABANDONED",
    durationMs,
    errorCount: input.errorCount,
    resumeCount: input.resumeCount,
    resumeSucceeded: input.resumeCount === 0
      ? null
      : input.state === "COMPLETED"
        ? true
        : input.state === "ABANDONED"
          ? false
          : null,
  };
}
