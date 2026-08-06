import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectSensitiveData } from "./_core/privacyGate";
import { resolveTenantId } from "./_core/tenant";

describe("HRB privacy and isolation gates", () => {
  it("rejects missing, default, and numeric fallback tenants", () => {
    expect(() => resolveTenantId(null)).toThrow();
    expect(() => resolveTenantId({ tenantId: "" } as any)).toThrow();
    expect(() => resolveTenantId({ tenantId: "default" } as any)).toThrow();
    expect(() => resolveTenantId({ tenantId: "1" } as any)).toThrow();
  });

  it("accepts a server-attached tenant membership", () => {
    expect(resolveTenantId({ tenantId: "barq-ghaith" } as any)).toBe("barq-ghaith");
  });

  it("detects common personal-data patterns before external AI processing", () => {
    expect(detectSensitiveData("رقم الهوية 1023456789")).toContain("رقم هوية أو إقامة");
    expect(detectSensitiveData("اتصل على 0551234567")).toContain("رقم جوال سعودي");
    expect(detectSensitiveData("البريد driver@example.com")).toContain("بريد إلكتروني");
    expect(detectSensitiveData("الموقع 24.7136,46.6753")).toContain("إحداثيات موقع دقيقة");
    expect(detectSensitiveData("اشرح مفهوم إدارة الأسطول دون بيانات حقيقية")).toEqual([]);
  });

  it("keeps production voice and storage paths independent from Manus Forge", () => {
    const root = process.cwd();
    const files = [
      "server/storage.ts",
      "server/routers/storagePresign.ts",
      "server/routers/voice.ts",
      "server/_core/index.ts",
    ];
    for (const file of files) {
      const content = fs.readFileSync(path.join(root, file), "utf8");
      expect(content).not.toContain("BUILT_IN_FORGE");
      expect(content).not.toContain("manus-storage");
    }
  });

  it("compiles legacy business data routes closed", () => {
    const content = fs.readFileSync(path.join(process.cwd(), "server/_core/trpc.ts"), "utf8");
    expect(content).toContain("بوابة البيانات الحقيقية مغلقة مؤقتاً");
    expect(content).toContain("REAL_DATA_PATH_PREFIXES");
  });
});
