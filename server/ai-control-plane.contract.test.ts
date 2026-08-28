import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("HRB sovereign AI control-plane contract", () => {
  it("keeps owner orchestration behind the governed gateway", () => {
    const source = read("server/routers/aiOrchestrator.ts");

    expect(source).toContain("platformOwnerProcedure");
    expect(source).toContain("hrbChatCompletion");
    expect(source).toContain("externalProcessingApproved: z.literal(true)");
    expect(source).not.toContain("publicProcedure");
    expect(source).not.toContain("protectedProcedure");
    expect(source).not.toContain("invokeLLM");
    expect(source).not.toMatch(/status:\s*['\"](?:active|standby)['\"]/i);
  });

  it("requires approval and tenant attribution at the text gateway", () => {
    const source = read("server/_core/aiProviderAdapter.ts");

    expect(source).toContain("HRB_AI_EXTERNAL_PROCESSING_ENABLED");
    expect(source).toContain("external_processing_approved !== true");
    expect(source).toContain("tenant_id");
    expect(source).toContain("correlation_id");
    expect(source).toContain("ai_usage_log");
    expect(source).toContain("agent_id");
    expect(source).toContain("request_kind");
  });

  it("uses the encrypted tenant provider registry as the canonical secret source", () => {
    const textGateway = read("server/_core/aiProviderAdapter.ts");
    const compatibleGateway = read("server/_core/aiMediaGateway.ts");

    expect(textGateway).toContain('import { decryptSecret } from "./secretCrypto"');
    expect(textGateway).toContain("api_key_encrypted");
    expect(textGateway).toContain('source: "tenant_registry"');
    expect(textGateway).toContain('process.env.HRB_AI_LEGACY_ENV_FALLBACK !== "true"');
    expect(textGateway).toContain('source: "legacy_env"');
    expect(compatibleGateway).toContain('import { decryptSecret } from "./secretCrypto"');
    expect(compatibleGateway).toContain("api_key_encrypted");
    expect(compatibleGateway).toContain("ai_usage_log");
  });

  it("turns the legacy LLM API into a tenant-bound gateway adapter", () => {
    const legacy = read("server/_core/llm.ts");
    const trpc = read("server/_core/trpc.ts");
    const context = read("server/_core/aiExecutionContext.ts");

    expect(legacy).toContain("getAiExecutionContext");
    expect(legacy).toContain("hrbOpenAICompatibleCompletion");
    expect(legacy).toContain("AI_EXECUTION_CONTEXT_REQUIRED");
    expect(legacy).not.toContain("forge.manus.im");
    expect(legacy).not.toContain("ENV.forgeApiKey");
    expect(legacy).not.toMatch(/\bfetch\s*\(/);

    expect(trpc).toContain("runWithAiExecutionContext");
    expect(trpc).toContain("await assertLegalDataAdmission(tenantId)");
    expect(context).toContain("AsyncLocalStorage");
    expect(context).toContain("externalProcessingApproved: true");
  });

  it("keeps control-plane status owner-only and secret-free", () => {
    const source = read("server/_core/systemRouter.ts");

    expect(source).toMatch(/controlPlaneStatus:\s*platformOwnerProcedure/);
    expect(source).toContain("secretValuesIncluded: false");
    expect(source).toContain("externalHealthChecksPerformed: false");
    expect(source).toContain("realDataReadsPerformed: false");
  });
});
