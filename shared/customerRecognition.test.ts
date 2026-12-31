import { describe, expect, it } from "vitest";
import {
  classifyCustomerIdentifier,
  establishmentAlerts,
  ESTABLISHMENT_CAPABILITIES,
  planManualActivity,
} from "./customerRecognition";

describe("customer recognition", () => {
  it("classifies a national id, a unified registration and a commercial registration", () => {
    expect(classifyCustomerIdentifier("١٠١٢٣٤٥٦٧٨")).toEqual({ kind: "NATIONAL_ID", normalized: "1012345678" });
    expect(classifyCustomerIdentifier("2012345678")).toEqual({ kind: "NATIONAL_ID", normalized: "2012345678" });
    expect(classifyCustomerIdentifier("7001234567")).toEqual({ kind: "UNIFIED_REGISTRATION", normalized: "7001234567" });
    expect(classifyCustomerIdentifier("4030123456")).toEqual({ kind: "COMMERCIAL_REGISTRATION", normalized: "4030123456" });
    expect(classifyCustomerIdentifier("123")).toBeNull();
  });

  it("keeps government and Wathq off and accepts a manual activity missing from the disclosure", () => {
    expect(ESTABLISHMENT_CAPABILITIES.find(item => item.id === "government")?.label).toBe("غير مفعّل");
    expect(ESTABLISHMENT_CAPABILITIES.find(item => item.id === "wathq")?.state).toBe("OFF");
    const planned = planManualActivity(
      [{ name: "المقاولات", source: "DISCLOSURE", note: null }],
      "نشاط سيُضاف غداً",
      "لم يرد في الكشف",
    );
    expect(planned).toEqual({
      ok: true,
      activity: { name: "نشاط سيُضاف غداً", source: "MANUAL", note: "لم يرد في الكشف" },
    });
    expect(planManualActivity([{ name: "المقاولات", source: "DISCLOSURE", note: null }], "المقاولات")).toEqual({
      ok: false,
      reason: "DUPLICATE",
    });
    const alerts = establishmentAlerts({
      hasSummary: true,
      activities: [
        { name: "المقاولات", source: "DISCLOSURE", note: null },
        { name: "نشاط سيُضاف غداً", source: "MANUAL", note: "لم يرد في الكشف" },
      ],
    });
    expect(alerts.map(alert => alert.code)).toEqual([
      "GOVERNMENT_LOOKUP_OFF",
      "WATHQ_REGISTRATION_OFF",
      "MANUAL_ACTIVITY_NOT_IN_DISCLOSURE",
    ]);
  });
});
