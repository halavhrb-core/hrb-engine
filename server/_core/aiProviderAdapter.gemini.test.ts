import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hrbChatCompletion, type ChatCompletionRequest } from "./aiProviderAdapter";

const { execute, send, decrypt } = vi.hoisted(() => ({
  execute: vi.fn(), send: vi.fn(), decrypt: vi.fn(),
}));
vi.mock("../db", () => ({ getDb: async () => ({ execute }) }));
vi.mock("./secretCrypto", () => ({ decryptSecret: decrypt }));
vi.mock("./errorHandler", () => ({ generateCorrelationId: () => "test-id" }));

const request: ChatCompletionRequest = {
  messages: [{ role: "user", content: "HRB" }],
  tenant_id: "test-tenant", user_id: "test-user", session_id: "test-session",
  external_processing_approved: true,
};
const result = {
  choices: [{ message: { role: "assistant", content: "HRB" } }],
  model: "gemini-3.5-flash-lite",
  usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 },
};

function registry(row: Record<string, unknown>) {
  // Existing OpenAI and DeepSeek credential queries run before Gemini.
  execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [row] });
}

describe("optional Gemini transport (simulated network and tenant registry)", () => {
  beforeEach(() => {
    execute.mockReset().mockResolvedValue({ rows: [] });
    send.mockReset().mockImplementation(async () => Response.json(result));
    decrypt.mockReset().mockReturnValue("test-registry");
    vi.stubGlobal("fetch", send);
    for (const [key, value] of Object.entries({
      HRB_AI_EXTERNAL_PROCESSING_ENABLED: "true",
      HRB_GEMINI_CHAT_ENABLED: "true", HRB_AI_LEGACY_ENV_FALLBACK: "true",
      HRB_GEMINI_TENANT_ID: "test-tenant", GEMINI_API_KEY: "test-environment",
      HRB_GEMINI_CHAT_MODEL: "", HRB_N8N_AI_ROUTER_URL: "",
      OPENAI_API_KEY: "", DEEPSEEK_API_KEY: "",
    })) vi.stubEnv(key, value);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends only approved message fields to a fixed endpoint and records usage", async () => {
    const reply = await hrbChatCompletion(request);
    expect(reply._hrb).toMatchObject({ provider_used: "gemini", credential_source: "legacy_env" });
    expect(send).toHaveBeenCalledOnce();
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(init.redirect).toBe("error");
    expect(init.headers.Authorization).toBe("Bearer test-environment");
    expect(JSON.parse(init.body)).toEqual({
      model: "gemini-3.5-flash-lite", messages: request.messages,
      temperature: 0.3, max_tokens: 1024,
    });
    expect(execute.mock.calls.length).toBeGreaterThan(3);
    expect(JSON.stringify(reply)).not.toContain("test-environment");
  });

  it("uses a tenant's own encrypted credential and ignores arbitrary endpoint overrides", async () => {
    registry({ is_active: true, api_key_encrypted: "ciphertext", model_name: "gemini-2.5-flash-lite",
      api_endpoint: "https://untrusted.invalid" });
    vi.stubEnv("HRB_AI_LEGACY_ENV_FALLBACK", "false");
    const reply = await hrbChatCompletion(request);
    expect(reply._hrb.credential_source).toBe("tenant_registry");
    expect(decrypt).toHaveBeenCalledWith("ciphertext");
    const [url, init] = send.mock.calls[0];
    expect(new URL(url).hostname).toBe("generativelanguage.googleapis.com");
    expect(init.headers.Authorization).toBe("Bearer test-registry");
    expect(JSON.parse(init.body).model).toBe("gemini-2.5-flash-lite");
  });

  it.each(["HRB_AI_EXTERNAL_PROCESSING_ENABLED", "HRB_GEMINI_CHAT_ENABLED",
    "HRB_AI_LEGACY_ENV_FALLBACK", "HRB_GEMINI_TENANT_ID", "GEMINI_API_KEY"])(
    "does not use an environment credential without %s", async key => {
      vi.stubEnv(key, "");
      await expect(hrbChatCompletion(request)).rejects.toThrow();
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each([
    { external_processing_approved: false }, { tenant_id: "unrelated" },
    { tenant_id: undefined }, { user_id: undefined }, { model: "unrequested-provider" },
    { messages: [{ role: "system" as const, content: "test@example.invalid" }, ...request.messages] },
  ])("blocks missing approval, wrong scope or sensitive content (%#)", async overrides => {
    await expect(hrbChatCompletion({ ...request, ...overrides })).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("does not bypass a disabled tenant configuration", async () => {
    registry({ is_active: false, api_key_encrypted: "ciphertext" });
    await expect(hrbChatCompletion(request)).rejects.toThrow("AI_NOT_CONFIGURED");
    expect(send).not.toHaveBeenCalled();
  });

  it("does not bypass a failed registry check", async () => {
    execute.mockRejectedValue(new Error("registry unavailable"));
    await expect(hrbChatCompletion(request)).rejects.toThrow("AI_NOT_CONFIGURED");
    expect(send).not.toHaveBeenCalled();
  });

  it("does not bypass a failed decryption", async () => {
    registry({ is_active: true, api_key_encrypted: "ciphertext" });
    decrypt.mockImplementation(() => { throw new Error("unreadable"); });
    await expect(hrbChatCompletion(request)).rejects.toThrow("AI_NOT_CONFIGURED");
    expect(send).not.toHaveBeenCalled();
  });

  it("preserves the existing provider order", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    vi.stubEnv("DEEPSEEK_API_KEY", "test-deepseek");
    const reply = await hrbChatCompletion(request);
    expect(reply._hrb.provider_used).toBe("openai");
    expect(send).toHaveBeenCalledOnce();
    expect(new URL(send.mock.calls[0][0]).hostname).toBe("api.openai.com");
  });

  it.each([401, 200])("rejects provider errors and empty responses without replay (%i)", async status => {
    send.mockResolvedValueOnce(Response.json({ error: "private-error" }, { status }));
    await expect(hrbChatCompletion(request)).rejects.toThrow("AI_UNAVAILABLE:test-id");
    expect(send).toHaveBeenCalledOnce();
  });
});
