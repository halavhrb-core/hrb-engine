import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  admission: vi.fn(),
  consent: vi.fn(),
  completion: vi.fn(),
  legalAssert: vi.fn(),
  consentAssert: vi.fn(),
}));
vi.mock("./routers/accountingBaseline", () => ({ accountingBaselineRouter: { createCaller: vi.fn() } }));
vi.mock("./db", () => ({ getDb: async () => ({ execute: mocks.execute }) }));
vi.mock("./_core/trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<any>().create();
  return { router: t.router, tenantProcedure: t.procedure, admittedEnterpriseProcedure: () => t.procedure };
});
vi.mock("./_core/legalDataAdmission", () => ({
  evaluateLegalDataAdmission: mocks.admission,
  getConsentStatus: mocks.consent,
  assertLegalDataAdmission: mocks.legalAssert,
  assertUserConsent: mocks.consentAssert,
}));
vi.mock("./_core/aiProviderAdapter", () => ({
  getN8nRouterUrl: () => process.env.HRB_N8N_AI_ROUTER_URL?.trim() || undefined,
  getProviderState: () => "NOT_CONFIGURED",
  hrbChatCompletion: mocks.completion,
}));
vi.mock("./services/operationsSnapshot", () => ({ operationsSnapshot: async () => ({ metrics: [] }) }));
vi.mock("./auth/enterpriseAccess", () => ({ assertEnterpriseAccess: async () => ({ tenantId: "tenant-a" }) }));
vi.mock("./auth/auditRecorder", () => ({ recordAuditEvent: async () => undefined }));

function queueContext(providers: Array<{ provider_type: string; connection_status: string }> = []) {
  mocks.execute
    .mockResolvedValueOnce({ rows: [{ id: "tenant-a", name: "Synthetic factory", is_active: true }] })
    .mockResolvedValueOnce({ rows: [{ template_id: "FACTORY", state: "APPLIED" }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: providers });
}
async function caller() {
  const { tenantAdvisorRouter } = await import("./routers/tenantAdvisor");
  return tenantAdvisorRouter.createCaller({ tenantId: "tenant-a", user: { id: 7 } } as any);
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.execute.mockReset();
  mocks.admission.mockResolvedValue({ allowed: true });
  mocks.consent.mockResolvedValue({ ai_external_processing: true });
  mocks.completion.mockResolvedValue({
    choices: [{ message: { content: "Verified answer" } }],
    _hrb: { provider_used: "n8n-router", correlation_id: "synthetic-correlation" },
  });
  vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
  vi.stubEnv("HRB_N8N_AI_ROUTER_URL", "https://synthetic.invalid/router");
  vi.stubEnv("HRB_AI_LEGACY_ENV_FALLBACK", "false");
});
afterEach(() => vi.unstubAllEnvs());

describe("advisor readiness without prior health receipt", () => {
  it("allows the first configured request and runs admission/consent assertions", async () => {
    queueContext();
    const result = await (await caller()).ask({ message: "مخزون المصنع", history: [] });
    expect(result.status).toBe("READY");
    expect(mocks.legalAssert).toHaveBeenCalledWith("tenant-a");
    expect(mocks.consentAssert).toHaveBeenCalledWith("tenant-a", 7, "ai_external_processing");
    expect(mocks.completion).toHaveBeenCalledOnce();
    expect(mocks.completion.mock.calls[0][0].tenant_id).toBe("tenant-a");
  });
  it.each(["ألوان الملصقات", "حرارة الثلاجة", "QR", "WhatsApp", "نظافة الأرضيات"])(
    "routes merchant request %s through the existing provider and guards", async message => {
      queueContext();
      const result = await (await caller()).ask({ message, history: [] });
      expect(result.status).toBe("READY");
      expect(mocks.legalAssert).toHaveBeenCalledWith("tenant-a");
      expect(mocks.consentAssert).toHaveBeenCalledWith("tenant-a", 7, "ai_external_processing");
      const system = mocks.completion.mock.calls[0][0].messages[0].content;
      expect(system).toContain("وردي غامق للأجهزة");
      expect(system).toContain("قراءة تحقق");
    }
  );
  it("keeps a QR question local when external consent is absent", async () => {
    queueContext();
    mocks.consent.mockResolvedValue({ ai_external_processing: false });
    const result = await (await caller()).ask({ message: "ألوان الملصقات", history: [] });
    expect(result.status).toBe("LOCAL_READY");
    expect(mocks.completion).not.toHaveBeenCalled();
  });
  it("separates configured/attemptable from healthy in status", async () => {
    queueContext();
    const result = await (await caller()).status();
    expect(result.ai.canUseAdvisor).toBe(true);
    expect(result.ai.textGatewayHealthy).toBe(false);
    expect(result.ai.managedTextGatewayState).toBe("NOT_CONFIGURED");
  });
  it("recognizes DeepSeek text configuration without claiming vision", async () => {
    vi.stubEnv("HRB_N8N_AI_ROUTER_URL", "");
    queueContext([{ provider_type: "deepseek", connection_status: "ACTIVE" }]);
    const result = await (await caller()).status();
    expect(result.ai.canUseAdvisor).toBe(true);
    expect(result.ai.textGatewayHealthy).toBe(true);
    expect(result.ai.directVisionConfigured).toBe(false);
  });
  it.each(["admission", "consent", "disabled", "unconfigured"])("retains LOCAL_READY when %s blocks external AI", async blocker => {
    if (blocker === "admission") mocks.admission.mockResolvedValue({ allowed: false });
    if (blocker === "consent") mocks.consent.mockResolvedValue({ ai_external_processing: false });
    if (blocker === "disabled") vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    if (blocker === "unconfigured") vi.stubEnv("HRB_N8N_AI_ROUTER_URL", "");
    queueContext();
    const result = await (await caller()).ask({ message: "مخزون المصنع", history: [] });
    expect(result.status).toBe("LOCAL_READY");
    expect(mocks.completion).not.toHaveBeenCalled();
  });
});
