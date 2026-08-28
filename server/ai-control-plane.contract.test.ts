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

  it("requires approval and tenant attribution at the gateway", () => {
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
    const source = read("server/_core/aiProviderAdapter.ts");

    expect(source).toContain('import { decryptSecret } from "./secretCrypto"');
    expect(source).toContain("api_key_encrypted");
    expect(source).toContain('source: "tenant_registry"');
    expect(source).toContain('process.env.HRB_AI_LEGACY_ENV_FALLBACK !== "true"');
    expect(source).toContain('source: "legacy_env"');
  });

  it("keeps control-plane status owner-only and secret-free", () => {
    const source = read("server/_core/systemRouter.ts");

    expect(source).toMatch(/controlPlaneStatus:\s*platformOwnerProcedure/);
    expect(source).toContain("secretValuesIncluded: false");
    expect(source).toContain("externalHealthChecksPerformed: false");
    expect(source).toContain("realDataReadsPerformed: false");
  });

  it("documents the remaining legacy compatibility boundary instead of claiming false completion", () => {
    const evidence = read("docs/operations/evidence/OWNER_ACCOUNT_AI_CONTROL_PLANE_20260828.md");
    expect(evidence).toContain("ALL_AI_CALLS_SINGLE_GATEWAY=PASS");
    expect(evidence).toContain("_core/llm.ts");
    expect(evidence).toContain("remain a separate migration target");
  });
});
