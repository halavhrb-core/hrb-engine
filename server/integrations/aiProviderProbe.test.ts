import { describe, expect, it, vi } from "vitest";
import { probeAiProvider } from "./aiProviderProbe";

describe("AI provider live probe", () => {
  it("uses Google Gemini models endpoint without putting the key in the URL", async () => {
    const request = vi.fn(async (url: string, init?: RequestInit) => new Response(JSON.stringify({ models: [] }), { status: 200 }));
    const result = await probeAiProvider({ providerType: "gemini", apiKey: "secret-gemini-key" }, request as typeof fetch);
    expect(result).toEqual({ verified: true, code: "ACTIVE" });
    expect(request).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models",
      expect.objectContaining({ headers: expect.objectContaining({ "x-goog-api-key": "secret-gemini-key" }) }),
    );
    expect(String(request.mock.calls[0]?.[0])).not.toContain("secret-gemini-key");
  });

  it("maps authentication and rate-limit failures without exposing provider payloads", async () => {
    const auth = vi.fn(async () => new Response("denied", { status: 401 }));
    const limited = vi.fn(async () => new Response("limited", { status: 429 }));
    expect(await probeAiProvider({ providerType: "openai", apiKey: "x" }, auth as typeof fetch)).toEqual({ verified: false, code: "AUTH_FAILED" });
    expect(await probeAiProvider({ providerType: "deepseek", apiKey: "x" }, limited as typeof fetch)).toEqual({ verified: false, code: "RATE_LIMITED" });
  });

  it("fails closed for providers without an approved probe", async () => {
    expect(await probeAiProvider({ providerType: "custom", apiKey: "x" })).toEqual({ verified: false, code: "UNSUPPORTED_PROVIDER" });
  });
});
