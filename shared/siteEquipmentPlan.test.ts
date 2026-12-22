import { describe, expect, it } from "vitest";
import { buildSiteEquipmentPlan } from "./siteEquipmentPlan";

describe("documented site vs verified device connectivity", () => {
  const zones = [
    {
      zoneId: "zone-production", zoneNameAr: "الإنتاج", zoneType: "production",
      confidence: 0.6,
      blind_spots: [{ area_ar: "مدخل الإنتاج", reason_ar: "لا تظهر التغطية كاملة",
        risk_level: "HIGH", confidence: 0.75 }],
      recommended_camera_count: 2,
    },
    {
      zoneId: "zone-warehouse", zoneNameAr: "المستودع", zoneType: "warehouse",
      blind_spots: [], recommended_camera_count: 0,
    },
  ] as const;

  it("generates an evidence-attributed installation review plan without inventing any live device", () => {
    const plan = buildSiteEquipmentPlan(zones);
    expect(plan.approvalStatus).toBe("DRAFT_REQUIRES_REVIEW");
    expect(plan.documentationStatus).toBe("RECORDED");
    expect(plan.connectionsVerified).toBe(0);
    expect(plan.deviceConnectionPercent).toBeNull();
    expect(plan.items.some(item => item.category === "CAMERA" && item.evidenceSource === "AI_BLIND_SPOT")).toBe(true);
    expect(plan.items.some(item => item.category === "SCALE" && item.zoneId === "zone-production")).toBe(true);
    expect(plan.items.some(item => item.category === "SENSOR" && item.zoneId === "zone-warehouse")).toBe(true);
    expect(plan.items.every(item => item.connectionStatus === "NOT_VERIFIED" &&
      item.testStatus === "NOT_VERIFIED" && item.requiresFieldSurvey)).toBe(true);
    expect(new Set(plan.items.map(item => item.id)).size).toBe(plan.items.length);
  });

  it("never fabricates measurements, verified installation, geometry, or device counts from an empty scan", () => {
    const plan = buildSiteEquipmentPlan([]);
    expect(plan.items).toHaveLength(0);
    expect(plan.deviceConnectionPercent).toBeNull();
    expect(JSON.stringify(plan)).not.toMatch(/CONNECTED|TESTED|INSTALLED|coordinates/i);
  });

  it("limits model-generated camera estimates and sanitizes unsafe numeric values", () => {
    const plan = buildSiteEquipmentPlan([{
      zoneId: "one", zoneNameAr: "المدخل", zoneType: "yard",
      recommended_camera_count: Number.POSITIVE_INFINITY,
      blind_spots: [{ area_ar: "نقطة عمياء", risk_level: "CRITICAL", confidence: 50 }],
    }]);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].confidence).toBe(1);
    expect(plan.items[0].priority).toBe("CRITICAL");
    expect(plan.items[0].connectionStatus).toBe("NOT_VERIFIED");
  });
});
