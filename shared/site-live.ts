export const SITE_SOURCE_OPTIONS = [
  {
    id: "BROWSER_CAMERA",
    label: "كاميرا هذا الهاتف",
    available: true,
    requirements: "إذن الكاميرا وبقاء صفحة البث مفتوحة",
  },
  {
    id: "BROWSER_SCREEN",
    label: "مشاركة شاشة المتصفح",
    available: true,
    requirements: "متصفح يدعم مشاركة الشاشة واختيار النافذة",
  },
  {
    id: "HIK_CONNECT",
    label: "Hik-Connect",
    available: false,
    requirements: "اعتماد تطبيق المزود وموصل بث واختبار الجهاز",
  },
  {
    id: "DAHUA",
    label: "Dahua / DMSS",
    available: false,
    requirements: "موصل معتمد من الشركة وتفويض الجهاز",
  },
  {
    id: "ONVIF_RTSP",
    label: "مسجل أو كاميرا ONVIF / RTSP",
    available: false,
    requirements: "بوابة وسائط تصل إلى المسجل وتتحقق من بياناته",
  },
] as const;
export type SiteSourceKind = "BROWSER_CAMERA" | "BROWSER_SCREEN";
export function siteLinkAssessment(source: string) {
  const entry = SITE_SOURCE_OPTIONS.find(x => x.id === source);
  return {
    sourceSupported: entry?.available === true,
    requirement:
      entry?.requirements ?? "يلزم تعريف موصل الشركة واختبار صلاحياته",
    licenseDecision: "VERIFY_PROVIDER_TERMS" as const,
    purchaseEnabled: false,
    aiVideoAnalysis: "NOT_CONNECTED" as const,
    recommendation:
      "لا يُشترى ترخيص قبل التحقق من قدرات الجهاز والخطة الحالية؛ اختيار مزود الذكاء لا يربط البث تلقائيًا.",
  };
}
