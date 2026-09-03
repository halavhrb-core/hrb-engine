export type IntegrationConnectionMode = "OAUTH" | "PROVIDER_PORTAL" | "SERVER_CONFIGURATION";

export interface IntegrationCatalogEntry {
  id: string;
  nameAr: string;
  descriptionAr: string;
  /** Sector is a display/grouping aid only; it never grants access or selects a vendor. */
  sector: "CORE" | "RETAIL" | "LOGISTICS";
  /** Every catalog service is tenant-optional and can be disabled by its owner. */
  optionalForTenant: true;
  /** A provider contract is required before live operational data can be accepted. */
  requiresProviderContract: boolean;
  connectionMode: IntegrationConnectionMode;
  /** A non-secret URL only. Credentials are never carried in a URL. */
  startUrl: string | null;
  /** Human-readable prerequisite, never a claim that the provider is connected. */
  prerequisiteAr: string;
}

/**
 * Canonical connect catalogue. A provider portal opening is a hand-off, not a
 * fake success: HRB records the request as awaiting authorization and refreshes
 * its real server-held readiness after the user returns.
 */
export const INTEGRATION_CATALOG: readonly IntegrationCatalogEntry[] = [
  {
    id: "microsoft",
    nameAr: "Microsoft المؤسسي",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "دخول مؤسسي وتفويض Microsoft Entra",
    connectionMode: "OAUTH",
    startUrl: "/api/auth/oauth/microsoft",
    prerequisiteAr: "يلزم اكتمال إعداد تطبيق Microsoft لدى HRB قبل التفويض.",
  },
  {
    id: "google_maps",
    nameAr: "Google Maps",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "خرائط وتوجيه ومسافات للمركبات والطلبات",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://console.cloud.google.com/google/maps-apis/credentials",
    prerequisiteAr: "يلزم مفتاح خادم مقيّد ومشروع Google مفوتر؛ لا يُنشأ المفتاح داخل المتصفح.",
  },
  {
    id: "n8n",
    nameAr: "أتمتة العمليات",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "طلبات الموافقة والتدفقات والإشعارات الموثقة",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "تُدار مفاتيح التشغيل من إعدادات الخادم المحمية، ثم تُفحص آليًا.",
  },
  {
    id: "stc",
    nameAr: "STC / الرسائل",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "قنوات الرسائل والتنبيهات حسب عقد المزود المعتمد",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://www.stc.com.sa/",
    prerequisiteAr: "يتطلب عقد الخدمة وبيانات واجهة المزود؛ لا تدّعي HRB وجود واجهة عامة موحدة قبل اعتماد المزود.",
  },
  {
    id: "email",
    nameAr: "البريد المؤسسي",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "رموز التحقق والإشعارات وسجل التسليم",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب بيانات SMTP أو مزود بريد مفوضة محفوظة على الخادم فقط.",
  },
  {
    id: "whatsapp",
    nameAr: "WhatsApp Business",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "إشعارات العملاء والسائقين عبر حساب أعمال موثق",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://developers.facebook.com/apps/",
    prerequisiteAr: "يتطلب تطبيق Meta Business ورقمًا معتمدًا؛ تعود HRB للتحقق بعد إعداد البيانات الخادمية.",
  },
  {
    id: "zatca",
    nameAr: "الفوترة الإلكترونية",
    sector: "CORE",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "حالة الربط الضريبي وتهيئة الفواتير",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب بيانات منشأة وشهادات معتمدة؛ لا تُخزن الشهادات في الواجهة.",
  },
  {
    id: "tga",
    nameAr: "هيئة النقل",
    sector: "LOGISTICS",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "موصل النقل بحسب الاعتماد التشغيلي المتاح",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب اعتماد واجهة وربطًا تشغيليًا رسميًا من الجهة أو الشريك.",
  },
  {
    id: "gps",
    nameAr: "تتبع المركبات GPS",
    sector: "LOGISTICS",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "تتبّع مباشر للمركبات بعد اعتماد مزود أجهزة وتحقق حي لكل مستأجر",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب مزود GPS متعاقدًا، بيانات خادمية محمية، وإيصال فحص موقّع؛ لا تظهر مواقع المركبات قبل ذلك.",
  },
  {
    id: "insurance",
    nameAr: "تأمين البضائع",
    sector: "LOGISTICS",
    optionalForTenant: true,
    requiresProviderContract: true,
    descriptionAr: "إدارة حالة وثيقة مسؤولية الناقل وربط الحملات بعد اعتماد المزود",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب مزود تأمين متعاقدًا وبيانات وثيقة؛ لا تُفعّل تغطية تأمينية بالواجهة وحدها.",
  },
  {
    id: "retail_pos_generic",
    nameAr: "نقطة بيع / كاشير (أي مزود)",
    descriptionAr: "استيراد مبيعات وإقفالات الشفتات من نظام POS يختاره مالك المنشأة.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: true,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "حدد اسم وإصدار مزود POS وطريقة القراءة الرسمية. لا تستقبل HRB مبيعات أو تسويات قبل عقد مزود واختبار اصطناعي.",
  },
  {
    id: "retail_erp_generic",
    nameAr: "نظام محاسبة وERP (أي مزود)",
    descriptionAr: "قراءة فواتير وموردين ومخزون من نظام المحاسبة المختار، مثل المحاسب الشامل عند توفر واجهته الرسمية.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: true,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "اسم المنتج وحده لا يكفي. يلزم الإصدار ووثيقة API أو تصدير رسمي موقّع وصلاحية قراءة فقط.",
  },
  {
    id: "retail_nvr_onvif",
    nameAr: "كاميرات وNVR عبر ONVIF",
    descriptionAr: "أحداث حركة أو عبث أو استلام وصفية فقط؛ تبقى الصور والفيديو في جهاز التسجيل المعتمد.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: true,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يلزم طراز NVR/كاميرا يدعم ONVIF، عزل شبكة، وتفويض مالك. ترفض HRB الفيديو والصور واللوحات والوجوه والبيانات الحيوية.",
  },
  {
    id: "retail_iot_sensor",
    nameAr: "حساسات الثلاجات والحرارة والوزن",
    descriptionAr: "أحداث قياس مختزلة للتنبيه والمراجعة، حسب المزوّد ونطاق الجهاز.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: true,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يلزم هوية الجهاز ودليل مزود وإثبات اختبار، ولا يؤدي تنبيه الحساس إلى تعديل مخزون أو قيد أو دفع تلقائي.",
  },
  {
    id: "retail_local_print_bridge",
    nameAr: "جسر طباعة إيصالات محلي",
    descriptionAr: "طباعة إيصال HRB التشغيلي من الجوال أو المتصفح إلى طابعة النظام المتاحة، عبر نافذة الطباعة أو جسر محلي معتمد.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: false,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "هذا مخرج محلي وليس موصل قراءة. تبدأ طباعة المتصفح بعد نجاح اختبار طابعة غير تجاري؛ الطباعة الصامتة تحتاج جسراً محلياً مثبتاً ومفوضاً ولا تحفظ HRB اسم الطابعة أو عنوانها أو تعريفها.",
  },
  {
    id: "retail_signed_export",
    nameAr: "استيراد ملف موقّع (CSV / Excel)",
    descriptionAr: "بديل عملي للأنظمة التي لا توفر واجهة API؛ يحوّل الملف إلى مسودة مراجعة مقيدة بالمستأجر.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: false,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يلزم نموذج أعمدة معتمد ومالك مصدر وإيصال تحقق؛ الاستيراد ليس كتابة عكسية في النظام المصدر.",
  },
  {
    id: "retail_custom_readonly",
    nameAr: "موصل مخصص للقراءة فقط",
    descriptionAr: "خيار لأي برنامج آخر يختاره المالك عند وجود واجهة موثقة أو تصدير رسمي قابل للتحقق.",
    sector: "RETAIL",
    optionalForTenant: true,
    requiresProviderContract: true,
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "لا يمكن قبول رابط أو مفتاح أو أمر مجهول. يلزم دليل مزود، نطاق قراءة أدنى، اختبار اصطناعي، وموافقة المالك قبل التفعيل.",
  },
] as const;

export function getIntegrationCatalogEntry(id: string): IntegrationCatalogEntry | null {
  return INTEGRATION_CATALOG.find(entry => entry.id === id) ?? null;
}
