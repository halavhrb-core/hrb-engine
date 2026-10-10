import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getDb: vi.fn(async () => null) }));
vi.mock("./_core/secretCrypto", () => ({ decryptSecret: vi.fn(() => "synthetic-key") }));

const messages = [
  { role: "system" as const, content: "Use only verified inventory facts." },
  { role: "user" as const, content: "We have three products." },
  { role: "assistant" as const, content: "There are three products." },
  { role: "user" as const, content: "How many products did I mention?" },
];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "true");
  vi.stubEnv("HRB_N8N_AI_ROUTER_URL", "https://synthetic.invalid/approved-router");
  vi.stubEnv("HRB_AI_LEGACY_ENV_FALLBACK", "false");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("approved AI transport", () => {
  it("bootstraps an untested route and preserves system/history and session", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ answer: "Three products.", model: "synthetic-gemini" })));
    vi.stubGlobal("fetch", fetch);
    const api = await import("./_core/aiProviderAdapter");
    expect(api.getProviderState("n8n")).toBe("NOT_CONFIGURED");
    const result = await api.hrbChatCompletion({ messages, external_processing_approved: true, tenant_id: "tenant-a", session_id: "session-a" });
    const payload = JSON.parse(fetch.mock.calls[0][1]!.body as string);
    expect(payload.messages).toEqual(messages);
    expect(payload.task).toBe(messages[3].content);
    expect(payload.tenant_id).toBe("tenant-a");
    expect(payload.session_id).toBe("session-a");
    expect(result._hrb.provider_used).toBe("n8n-router");
    expect(api.getProviderState("n8n")).toBe("ACTIVE");
  });
  it.each([
    [{ gemini_result: "Gemini text" }, "Gemini text"],
    [[{ output: "Agent text" }], "Agent text"],
    [{ text: "Plain text" }, "Plain text"],
  ])("normalizes documented text reply %j", async (reply, text) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(reply))));
    const { hrbChatCompletion } = await import("./_core/aiProviderAdapter");
    const result = await hrbChatCompletion({ messages, external_processing_approved: true });
    expect(result.choices[0].message.content).toBe(text);
    expect(result._hrb.provider_used).toBe("n8n-router");
  });
  it("has no implicit n8n destination", async () => {
    vi.stubEnv("HRB_N8N_AI_ROUTER_URL", "");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const api = await import("./_core/aiProviderAdapter");
    expect(api.getN8nRouterUrl()).toBeUndefined();
    await expect(api.hrbChatCompletion({ messages, external_processing_approved: true })).rejects.toThrow("AI_NOT_CONFIGURED");
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["system", "user", "assistant"])("screens sensitive %s content before every transport", async role => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { hrbChatCompletion } = await import("./_core/aiProviderAdapter");
    await expect(hrbChatCompletion({
      messages: [{ role: role as "system" | "user" | "assistant", content: "private@example.invalid" }, messages[3]],
      external_processing_approved: true,
    })).rejects.toThrow("أزل البيانات");
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([false, true])("never transmits when approval/global switch disallows (%s)", async approved => {
    if (approved) vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { hrbChatCompletion } = await import("./_core/aiProviderAdapter");
    await expect(hrbChatCompletion({ messages, external_processing_approved: approved })).rejects.toThrow("AI_EXTERNAL_PROCESSING_BLOCKED");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects object output instead of claiming a valid agent reply", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ output: { executor: "done" } }))));
    const api = await import("./_core/aiProviderAdapter");
    await expect(api.hrbChatCompletion({ messages, external_processing_approved: true })).rejects.toThrow("AI_NOT_CONFIGURED");
    expect(api.getProviderState("n8n")).toBe("DEGRADED");
  });
});
