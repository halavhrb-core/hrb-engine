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

export const SITE_LOCAL_RECORDING_MAX_SECONDS = 15 * 60;
export const SITE_RECORDING_TIMESLICE_MS = 1000;
export const SITE_RECORDING_MIME_TYPES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
] as const;

export function chooseSiteRecordingMime(
  isSupported: (mimeType: string) => boolean
): string | undefined {
  return SITE_RECORDING_MIME_TYPES.find(isSupported);
}

export function siteRecordingExtension(mimeType: string): "mp4" | "webm" {
  return mimeType.toLowerCase().includes("mp4") ? "mp4" : "webm";
}

export function siteRecordingFilename(
  timestamp: number,
  mimeType: string
): string {
  return `hrb-site-${timestamp}.${siteRecordingExtension(mimeType)}`;
}

export function shouldDownloadSiteRecording(input: {
  recorderFailed: boolean;
  bytes: number;
}): boolean {
  return !input.recorderFailed && Number.isFinite(input.bytes) && input.bytes > 0;
}

export function siteRecordingCapability(allowed: boolean) {
  return {
    mode: allowed ? ("LOCAL_DOWNLOAD" as const) : ("DISABLED" as const),
    maxDurationSeconds: allowed ? SITE_LOCAL_RECORDING_MAX_SECONDS : 0,
    serverStored: false,
    serverPlayback: false,
    retentionEnforcedByHrb: false,
  };
}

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
