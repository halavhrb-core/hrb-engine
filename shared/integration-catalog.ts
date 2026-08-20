export type IntegrationConnectionMode = "OAUTH" | "PROVIDER_PORTAL" | "SERVER_CONFIGURATION";

export interface IntegrationCatalogEntry {
  id: string;
  nameAr: string;
  descriptionAr: string;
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
    descriptionAr: "دخول مؤسسي وتفويض Microsoft Entra",
    connectionMode: "OAUTH",
    startUrl: "/api/auth/oauth/microsoft",
    prerequisiteAr: "يلزم اكتمال إعداد تطبيق Microsoft لدى HRB قبل التفويض.",
  },
  {
    id: "google_maps",
    nameAr: "Google Maps",
    descriptionAr: "خرائط وتوجيه ومسافات للمركبات والطلبات",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://console.cloud.google.com/google/maps-apis/credentials",
    prerequisiteAr: "يلزم مفتاح خادم مقيّد ومشروع Google مفوتر؛ لا يُنشأ المفتاح داخل المتصفح.",
  },
  {
    id: "n8n",
    nameAr: "أتمتة العمليات",
    descriptionAr: "طلبات الموافقة والتدفقات والإشعارات الموثقة",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "تُدار مفاتيح التشغيل من إعدادات الخادم المحمية، ثم تُفحص آليًا.",
  },
  {
    id: "stc",
    nameAr: "STC / الرسائل",
    descriptionAr: "قنوات الرسائل والتنبيهات حسب عقد المزود المعتمد",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://www.stc.com.sa/",
    prerequisiteAr: "يتطلب عقد الخدمة وبيانات واجهة المزود؛ لا تدّعي HRB وجود واجهة عامة موحدة قبل اعتماد المزود.",
  },
  {
    id: "email",
    nameAr: "البريد المؤسسي",
    descriptionAr: "رموز التحقق والإشعارات وسجل التسليم",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب بيانات SMTP أو مزود بريد مفوضة محفوظة على الخادم فقط.",
  },
  {
    id: "whatsapp",
    nameAr: "WhatsApp Business",
    descriptionAr: "إشعارات العملاء والسائقين عبر حساب أعمال موثق",
    connectionMode: "PROVIDER_PORTAL",
    startUrl: "https://developers.facebook.com/apps/",
    prerequisiteAr: "يتطلب تطبيق Meta Business ورقمًا معتمدًا؛ تعود HRB للتحقق بعد إعداد البيانات الخادمية.",
  },
  {
    id: "zatca",
    nameAr: "الفوترة الإلكترونية",
    descriptionAr: "حالة الربط الضريبي وتهيئة الفواتير",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب بيانات منشأة وشهادات معتمدة؛ لا تُخزن الشهادات في الواجهة.",
  },
  {
    id: "tga",
    nameAr: "هيئة النقل",
    descriptionAr: "موصل النقل بحسب الاعتماد التشغيلي المتاح",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب اعتماد واجهة وربطًا تشغيليًا رسميًا من الجهة أو الشريك.",
  },
  {
    id: "gps",
    nameAr: "تتبع المركبات GPS",
    descriptionAr: "تتبّع مباشر للمركبات بعد اعتماد مزود أجهزة وتحقق حي لكل مستأجر",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب مزود GPS متعاقدًا، بيانات خادمية محمية، وإيصال فحص موقّع؛ لا تظهر مواقع المركبات قبل ذلك.",
  },
  {
    id: "insurance",
    nameAr: "تأمين البضائع",
    descriptionAr: "إدارة حالة وثيقة مسؤولية الناقل وربط الحملات بعد اعتماد المزود",
    connectionMode: "SERVER_CONFIGURATION",
    startUrl: null,
    prerequisiteAr: "يتطلب مزود تأمين متعاقدًا وبيانات وثيقة؛ لا تُفعّل تغطية تأمينية بالواجهة وحدها.",
  },
] as const;

export function getIntegrationCatalogEntry(id: string): IntegrationCatalogEntry | null {
  return INTEGRATION_CATALOG.find(entry => entry.id === id) ?? null;
}
