import { describe, expect, it, vi } from "vitest";
import {
  probeAiProviderConnection,
  providerModelsEndpoint,
} from "./aiProviderConnectionProbe";

describe("AI provider connection probe", () => {
  it("builds only official HTTPS model endpoints", () => {
    expect(
      providerModelsEndpoint("openai", "https://api.openai.com/v1"),
    ).toBe("https://api.openai.com/v1/models");
    expect(
      providerModelsEndpoint(
        "openai",
        "https://api.openai.com/v1/chat/completions",
      ),
    ).toBe("https://api.openai.com/v1/models");
    expect(
      providerModelsEndpoint("openai", "http://api.openai.com/v1"),
    ).toBeNull();
    expect(
      providerModelsEndpoint("openai", "https://127.0.0.1/v1"),
    ).toBeNull();
    expect(providerModelsEndpoint("custom", "https://example.com/v1")).toBeNull();
  });

  it("marks a successful credential probe active without reading a body", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    const result = await probeAiProviderConnection({
      providerType: "openai",
      apiKey: "secret-test-key",
      fetchImpl,
    });

    expect(result.status).toBe("ACTIVE");
    expect(result.success).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.openai.com/v1/models",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer secret-test-key",
        }),
      }),
    );
  });

  it.each([
    [401, "AUTH_FAILED"],
    [403, "AUTH_FAILED"],
    [429, "RATE_LIMITED"],
    [500, "DEGRADED"],
  ] as const)("maps HTTP %s to %s", async (httpStatus, expectedStatus) => {
    const result = await probeAiProviderConnection({
      providerType: "openai",
      apiKey: "secret-test-key",
      fetchImpl: vi.fn(
        async () => new Response(null, { status: httpStatus }),
      ),
    });
    expect(result.success).toBe(false);
    expect(result.status).toBe(expectedStatus);
  });

  it("does not call the network for an unsupported or unsafe endpoint", async () => {
    const fetchImpl = vi.fn();
    const result = await probeAiProviderConnection({
      providerType: "openai",
      configuredEndpoint: "https://internal.example/v1",
      apiKey: "secret-test-key",
      fetchImpl,
    });
    expect(result.status).toBe("NOT_CONFIGURED");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
