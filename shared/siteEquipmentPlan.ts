/**
 * Evidence-first first-installation draft derived from an accepted spatial scan.
 * A photographed device is not connected; a recommended device is not installed.
 * Real CONNECTED/TESTED states must come from authenticated provider verification.
 */
export type SiteEquipmentCategory = "CAMERA" | "SENSOR" | "SCALE";
export type SiteEquipmentPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SiteEquipmentItem = {
  id: string;
  zoneId: string;
  zoneNameAr: string;
  category: SiteEquipmentCategory;
  labelAr: string;
  evidenceSource: "AI_BLIND_SPOT" | "AI_ESTIMATE" | "ZONE_PURPOSE_REVIEW";
  evidenceAr: string;
  priority: SiteEquipmentPriority;
  confidence: number | null;
  installationStatus: "REQUIRED" | "REVIEW_REQUIRED";
  connectionStatus: "NOT_VERIFIED";
  testStatus: "NOT_VERIFIED";
  requiresFieldSurvey: true;
};
export type SiteEquipmentPlan = {
  version: 1;
  approvalStatus: "DRAFT_REQUIRES_REVIEW";
  documentationStatus: "RECORDED";
  connectionsVerified: 0;
  deviceConnectionPercent: null;
  items: SiteEquipmentItem[];
  noteAr: string;
};

type ZoneReportInput = Record<string, unknown>;
const priorities = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const safeText = (x: unknown, fallback: string) =>
  typeof x === "string" && x.trim() ? x.trim().slice(0, 500) : fallback;
const confidence = (x: unknown) =>
  typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : null;
const priority = (x: unknown): SiteEquipmentPriority =>
  typeof x === "string" && priorities.has(x) ? x as SiteEquipmentPriority : "MEDIUM";
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(v => v && typeof v === "object" && !Array.isArray(v)).slice(0, 24) : [];

/** Does not infer device positions, prices, wiring or connectivity from photos. */
export function buildSiteEquipmentPlan(zones: readonly ZoneReportInput[]): SiteEquipmentPlan {
  const items: SiteEquipmentItem[] = [];
  for (const zone of zones.slice(0, 150)) {
    const zoneId = safeText(zone.zoneId, "unknown");
    const zoneNameAr = safeText(zone.zoneNameAr, "منطقة غير مسماة");
    const zoneType = safeText(zone.zoneType, "").toLowerCase();
    const spots = list(zone.blind_spots);
    for (const [index, spot] of spots.entries()) {
      items.push({
        id: zoneId + ":CAMERA:BLIND:" + index,
        zoneId, zoneNameAr, category: "CAMERA",
        labelAr: "مراجعة تركيب كاميرا لتغطية " + safeText(spot.area_ar, zoneNameAr),
        evidenceSource: "AI_BLIND_SPOT",
        evidenceAr: safeText(spot.reason_ar, "تقدير فجوة مرئية يحتاج معاينة ميدانية"),
        priority: priority(spot.risk_level),
        confidence: confidence(spot.confidence),
        installationStatus: "REVIEW_REQUIRED",
        connectionStatus: "NOT_VERIFIED",
        testStatus: "NOT_VERIFIED",
        requiresFieldSurvey: true,
      });
    }
    const rawCount = typeof zone.recommended_camera_count === "number" && Number.isFinite(zone.recommended_camera_count)
      ? Math.max(0, Math.floor(zone.recommended_camera_count)) : 0;
    for (let index = spots.length; index < Math.min(rawCount, 6); index++) {
      items.push({
        id: zoneId + ":CAMERA:ESTIMATE:" + index,
        zoneId, zoneNameAr, category: "CAMERA",
        labelAr: "مراجعة احتياج كاميرا إضافية في " + zoneNameAr,
        evidenceSource: "AI_ESTIMATE",
        evidenceAr: "عدد تقديري من تحليل الصور وليس تحديدًا هندسيًا للموضع",
        priority: "MEDIUM", confidence: confidence(zone.confidence),
        installationStatus: "REVIEW_REQUIRED",
        connectionStatus: "NOT_VERIFIED",
        testStatus: "NOT_VERIFIED",
        requiresFieldSurvey: true,
      });
    }
    if (zoneType === "production") {
      items.push({
        id: zoneId + ":SCALE:REVIEW", zoneId, zoneNameAr, category: "SCALE",
        labelAr: "تقييم الحاجة إلى ميزان إنتاج وربطه بالعمليات",
        evidenceSource: "ZONE_PURPOSE_REVIEW",
        evidenceAr: "نوع المنطقة: إنتاج؛ يتطلب جرد الأجهزة الحالية ومعرفة المعايرة والبروتوكول",
        priority: "LOW", confidence: null,
        installationStatus: "REVIEW_REQUIRED",
        connectionStatus: "NOT_VERIFIED", testStatus: "NOT_VERIFIED",
        requiresFieldSurvey: true,
      });
    }
    if (zoneType === "warehouse" || zoneType === "production") {
      items.push({
        id: zoneId + ":SENSOR:REVIEW", zoneId, zoneNameAr, category: "SENSOR",
        labelAr: "تقييم الحاجة إلى حساس بيئي مناسب لطبيعة المواد",
        evidenceSource: "ZONE_PURPOSE_REVIEW",
        evidenceAr: "اقتراح مراجعة فقط؛ نوع المستشعر وحدوده يحددهما المشغل بعد المعاينة",
        priority: "LOW", confidence: null,
        installationStatus: "REVIEW_REQUIRED",
        connectionStatus: "NOT_VERIFIED", testStatus: "NOT_VERIFIED",
        requiresFieldSurvey: true,
      });
    }
  }
  return {
    version: 1,
    approvalStatus: "DRAFT_REQUIRES_REVIEW",
    documentationStatus: "RECORDED",
    connectionsVerified: 0,
    deviceConnectionPercent: null,
    items,
    noteAr: "هذه قائمة تجهيز تقديرية مستخرجة من توثيق الموقع. لم يُثبت تركيب أو اتصال أو اختبار أي جهاز؛ يتطلب ذلك معاينة واعتمادًا وتحققًا فعليًا من مزود الجهاز. اكتمال التصوير لا يساوي اكتمال الاتصال.",
  };
}
