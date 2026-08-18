import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONSENT_POLICY_VERSION, LEGAL_DATA_GATE_NAME_AR } from "./_core/legalDataAdmission";
import { detectSensitiveData } from "./_core/privacyGate";
import { answerFromPrivateSources, listPrivateSourceBoundAgents, routePrivateAgent } from "./_core/sourceBoundAgents";
import { resolveTenantId } from "./_core/tenant";

describe("HRB privacy, admission, isolation, and private-source gates", () => {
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

  it("compiles all legacy business-data routes closed", () => {
    const content = fs.readFileSync(path.join(process.cwd(), "server/_core/trpc.ts"), "utf8");
    expect(LEGAL_DATA_GATE_NAME_AR).toBe("بوابة القبول النظامي للبيانات الحقيقية");
    expect(content).toContain("LEGAL_DATA_GATE_NAME_AR");
    expect(content).toContain("REAL_DATA_PATH_PREFIXES");
    expect(content).toContain("admittedTenantProcedure");
    expect(content).toContain('"accounting."');
    expect(content).toContain('"integrations."');
  });

  it("requires CRM customer routes to pass legal admission before real-data access", () => {
    const trpc = fs.readFileSync(path.join(process.cwd(), "server/_core/trpc.ts"), "utf8");
    const customers = fs.readFileSync(path.join(process.cwd(), "server/routers/customers.ts"), "utf8");
    expect(trpc).toContain("admittedEnterpriseProcedure");
    expect(customers).toContain('admittedEnterpriseProcedure("crm", "crm")');
    expect(customers).toContain('admittedEnterpriseProcedure("logistics", "fleet")');
    expect(customers).not.toContain('enterpriseProcedure("crm", "crm")');
  });

  it("requires logistics real-data routes to pass legal admission", () => {
    const expected = [
      ["shipments.ts", 'admittedEnterpriseProcedure("logistics", "fleet")'],
      ["drivers.ts", 'admittedEnterpriseProcedure("logistics", "fleet")'],
      ["vehicles.ts", 'admittedEnterpriseProcedure("logistics", "fleet")'],
      ["trips.ts", 'admittedEnterpriseProcedure("logistics", "fleet")'],
    ] as const;
    for (const [file, marker] of expected) {
      const content = fs.readFileSync(path.join(process.cwd(), "server/routers", file), "utf8");
      expect(content).toContain(marker);
      expect(content).not.toContain('enterpriseProcedure("logistics", "fleet")');
    }
    const vehicles = fs.readFileSync(path.join(process.cwd(), "server/routers/vehicles.ts"), "utf8");
    expect(vehicles).toContain('admittedEnterpriseAdminProcedure("logistics", "fleet")');
    const trips = fs.readFileSync(path.join(process.cwd(), "server/routers/trips.ts"), "utf8");
    expect(trips).toContain('admittedEnterpriseProcedure("logistics", "tracking")');
  });

  it("keeps external AI tenant-scoped, consent-gated, and independent from Manus Forge", () => {
    const root = process.cwd();
    const llm = fs.readFileSync(path.join(root, "server/_core/llm.ts"), "utf8");
    const tenantLlm = fs.readFileSync(path.join(root, "server/_core/tenantLlm.ts"), "utf8");
    const accounting = fs.readFileSync(path.join(root, "server/routers/accounting.ts"), "utf8");
    const accountingUi = fs.readFileSync(path.join(root, "client/src/pages/sectors/AccountingAIUpload.tsx"), "utf8");
    const legacyVoice = fs.readFileSync(path.join(root, "server/_core/voiceTranscription.ts"), "utf8");

    expect(llm).not.toContain("forge.manus.im");
    expect(llm).not.toContain("ENV.forgeApi");
    expect(llm).toContain("HRB_LLM_API_URL");
    expect(llm).toContain('hostname.includes("manus")');
    expect(llm).toContain('hostname.includes("forge")');

    expect(tenantLlm).toContain("assertTenantExternalAiEnabled");
    expect(tenantLlm).toContain("assertUserConsent");
    expect(tenantLlm).toContain('"ai_external_processing"');
    expect(tenantLlm).toContain('hostname.includes("manus")');
    expect(tenantLlm).toContain('hostname.includes("forge")');
    expect(tenantLlm).toContain("api_key_encrypted");
    expect(tenantLlm).toContain("monthly_budget_sar");

    expect(accounting).toContain("invokeTenantLLM");
    expect(accounting).toContain("assertExternalTextAllowed");
    expect(accounting).toContain("allowExternalProcessing: z.literal(true)");
    expect(accounting).not.toContain("invokeLLM({");
    expect(accounting).toContain("تحليل صور المستندات عبر AI خارجي مغلق");

    expect(accountingUi).toContain("allowExternalProcessing");
    expect(accountingUi).toContain("أوافق صراحة");
    expect(accountingUi).toContain("قيد التفعيل الآمن");

    expect(legacyVoice).not.toContain("ENV.forgeApi");
    expect(legacyVoice).toContain("LEGACY_FORGE_TRANSCRIPTION_DISABLED");
  });

  it("requires a versioned and revocable consent model", () => {
    expect(CONSENT_POLICY_VERSION).toMatch(/^HRB-PDPL-/);
    const content = fs.readFileSync(path.join(process.cwd(), "server/_core/systemRouter.ts"), "utf8");
    expect(content).toContain("grantConsent");
    expect(content).toContain("revokeConsent");
    expect(content).toContain("ownerActivationIsNotUserConsent");
  });

  it("uses direct restricted Google Maps configuration without Forge proxy", () => {
    const clientMap = fs.readFileSync(path.join(process.cwd(), "client/src/components/Map.tsx"), "utf8");
    const serverMap = fs.readFileSync(path.join(process.cwd(), "server/_core/map.ts"), "utf8");
    expect(clientMap).toContain("VITE_GOOGLE_MAPS_BROWSER_KEY");
    expect(clientMap).toContain("auth_referrer_policy=origin");
    expect(clientMap).not.toContain("BUILT_IN_FORGE");
    expect(serverMap).toContain("GOOGLE_MAPS_SERVER_API_KEY");
    expect(serverMap).not.toContain("BUILT_IN_FORGE");
  });

  it("keeps legal-data admission migration non-destructive and fail-closed", () => {
    const migration = fs.readFileSync(path.join(process.cwd(), "drizzle/0005_legal_data_admission.sql"), "utf8");
    expect(migration).toContain("legal_data_admissions");
    expect(migration).toContain("consent_events");
    expect(migration).toContain("DEFAULT 'LOCKED'");
    expect(migration).not.toMatch(/\bDROP\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
  });

  it("registers private owner agents with external knowledge disabled", () => {
    const agents = listPrivateSourceBoundAgents();
    expect(agents.length).toBeGreaterThanOrEqual(8);
    expect(agents.every(agent => agent.private_owner_only && agent.enabled)).toBe(true);
  });

  it("routes logistics questions to the logistics source agent", () => {
    expect(routePrivateAgent("ما حالة الشحنات والأسطول والخريطة؟").id).toBe("logistics");
  });

  it("returns only five-gate evidence for answerable private-agent questions", () => {
    const result = answerFromPrivateSources("ما حالة البيانات الحقيقية والخصوصية؟", "saudi-compliance");
    expect(result.status).toBe("ANSWERABLE");
    expect(result.restrictions.external_web).toBe("DENY");
    expect(result.restrictions.external_knowledge).toBe("DENY");
    expect(result.restrictions.model_synthesis).toBe("NOT_USED");
    expect(result.evidence.length).toBeGreaterThan(0);
    for (const evidence of result.evidence) {
      expect(evidence.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(evidence.gates).toHaveLength(5);
      expect(evidence.gates.every(gate => gate.status === "PASS")).toBe(true);
    }
  });

  it("refuses private-agent answers when no verified source supports the question", () => {
    const result = answerFromPrivateSources("ما رقم عقد مورد غير موجود في المصادر 998877665544؟", "market-research");
    expect(result.status).toBe("REFUSED_NO_VERIFIED_SOURCE");
    expect(result.evidence).toHaveLength(0);
    expect(result.answer).toContain("لا أملك مصدرًا معتمدًا");
  });
});
