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
    const audioGateway = read("server/_core/aiAudioGateway.ts");
    const imageGateway = read("server/_core/aiImageGateway.ts");

    expect(textGateway).toContain('import { decryptSecret } from "./secretCrypto"');
    expect(textGateway).toContain("api_key_encrypted");
    expect(textGateway).toContain('source: "tenant_registry"');
    expect(textGateway).toContain(
      'process.env.HRB_AI_LEGACY_ENV_FALLBACK !== "true"',
    );
    expect(textGateway).toContain('source: "legacy_env"');

    for (const gateway of [compatibleGateway, audioGateway, imageGateway]) {
      expect(gateway).toContain('import { decryptSecret } from "./secretCrypto"');
      expect(gateway).toContain("api_key_encrypted");
      expect(gateway).toContain("ai_usage_log");
      expect(gateway).toContain("HRB_AI_EXTERNAL_PROCESSING_ENABLED");
    }
    expect(imageGateway).toContain(
      'HRB_IMAGE_PROVIDER_NAME = "hrb-image-generation"',
    );
    expect(imageGateway).toContain("provider_type = 'custom'");
  });

  it("turns the legacy LLM API into an allowlisted tenant-bound gateway adapter", () => {
    const legacy = read("server/_core/llm.ts");
    const trpc = read("server/_core/trpc.ts");
    const context = read("server/_core/aiExecutionContext.ts");

    expect(legacy).toContain("getAiExecutionContext");
    expect(legacy).toContain("hrbOpenAICompatibleCompletion");
    expect(legacy).toContain("AI_EXECUTION_CONTEXT_REQUIRED");
    expect(legacy).toContain("LEGACY_AI_PROCEDURE_ALLOWLIST");
    expect(legacy).toContain('"accounting.analyzeTextForEntries"');
    expect(legacy).toContain('"accounting.analyzeFileForEntries"');
    expect(legacy).toContain("AI_LEGACY_PATH_NOT_APPROVED");
    expect(legacy).not.toContain("forge.manus.im");
    expect(legacy).not.toContain("ENV.forgeApiKey");
    expect(legacy).not.toMatch(/\bfetch\s*\(/);

    expect(trpc).toContain("runWithAiExecutionContext");
    expect(trpc).toContain("await assertLegalDataAdmission(tenantId)");
    expect(context).toContain("AsyncLocalStorage");
    expect(context).toContain("externalProcessingApproved: true");
  });

  it("routes voice transcription through the encrypted audio gateway", () => {
    const voice = read("server/routers/voice.ts");
    const legacyVoice = read("server/_core/voiceTranscription.ts");
    const audioGateway = read("server/_core/aiAudioGateway.ts");

    expect(voice).toContain("hrbTranscribeAudio");
    expect(voice).not.toContain("OPENAI_API_KEY");
    expect(voice).not.toContain("api.openai.com");
    expect(legacyVoice).toContain("getAiExecutionContext");
    expect(legacyVoice).toContain("hrbTranscribeAudio");
    expect(legacyVoice).not.toContain("ENV.forgeApiKey");
    expect(legacyVoice).not.toContain("BUILT_IN_FORGE_API_KEY");
    expect(audioGateway).toContain("api_key_encrypted");
    expect(audioGateway).toContain("voice-transcription");
  });

  it("routes image generation through a custom encrypted provider", () => {
    const image = read("server/_core/imageGeneration.ts");
    const gateway = read("server/_core/aiImageGateway.ts");

    expect(image).toContain("getAiExecutionContext");
    expect(image).toContain("hrbGenerateImage");
    expect(image).toContain("hrbListImageModels");
    expect(image).not.toContain("ENV.forgeApiKey");
    expect(image).not.toContain("BUILT_IN_FORGE_API_KEY");
    expect(gateway).toContain("api_key_encrypted");
    expect(gateway).toContain("hrb-image-generation");
  });

  it("keeps platform provider monitoring secret-free and non-probing", () => {
    const monitor = read("server/routers/platformMonitor.ts");

    expect(monitor).toContain("external_provider_probes_performed: false");
    expect(monitor).toContain("provider_secret_values_loaded: false");
    expect(monitor).toContain("ai_providers");
    expect(monitor).not.toContain("OPENAI_API_KEY");
    expect(monitor).not.toContain("DEEPSEEK_API_KEY");
    expect(monitor).not.toContain("providerHealth(");
  });

  it("records token request minute and provider-reported billing evidence", () => {
    const migration = read("drizzle/0050_ai_usage_pricing_modes.sql");
    const pricing = read("server/_core/aiPricing.ts");
    const providerRouter = read("server/routers/aiProviders.ts");
    const page = read("client/src/pages/settings/AIProvidersPage.tsx");

    for (const marker of [
      "pricing_mode",
      "cost_per_request_sar",
      "cost_per_minute_sar",
      "input_cost_per_1m_tokens_sar",
      "output_cost_per_1m_tokens_sar",
      "billing_unit",
      "billable_quantity",
      "cost_source",
    ]) {
      expect(migration).toContain(marker);
    }
    expect(pricing).toContain('billingUnit: "reported"');
    expect(pricing).toContain('billingUnit: "request"');
    expect(pricing).toContain('billingUnit: "minute"');
    expect(pricing).toContain('billingUnit: "token"');
    expect(providerRouter).toContain("platformOwnerProcedure");
    expect(providerRouter).toContain("pricing_mode");
    expect(providerRouter).toContain("billed_minutes");
    expect(page).toContain("طريقة احتساب التكلفة");
    expect(page).toContain("سعر الطلب الواحد (ر.س)");
    expect(page).toContain("سعر الدقيقة (ر.س)");
    expect(page).toContain("سعر مليون توكن إدخال (ر.س)");
  });

  it("keeps control-plane status owner-only and secret-free", () => {
    const source = read("server/_core/systemRouter.ts");

    expect(source).toMatch(/controlPlaneStatus:\s*platformOwnerProcedure/);
    expect(source).toContain("secretValuesIncluded: false");
    expect(source).toContain("externalHealthChecksPerformed: false");
    expect(source).toContain("realDataReadsPerformed: false");
  });
});
