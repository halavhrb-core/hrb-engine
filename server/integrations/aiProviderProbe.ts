export type AiProviderProbeInput = {
  providerType: string;
  apiKey: string;
};

export type AiProviderProbeResult = {
  verified: boolean;
  code: "ACTIVE" | "AUTH_FAILED" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE" | "UNSUPPORTED_PROVIDER";
};

const PROVIDERS: Record<string, { url: string; headers: (key: string) => Record<string, string> }> = {
  openai: {
    url: "https://api.openai.com/v1/models",
    headers: key => ({ Authorization: `Bearer ${key}` }),
  },
  codex: {
    url: "https://api.openai.com/v1/models",
    headers: key => ({ Authorization: `Bearer ${key}` }),
  },
  deepseek: {
    url: "https://api.deepseek.com/v1/models",
    headers: key => ({ Authorization: `Bearer ${key}` }),
  },
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/models",
    headers: key => ({ "x-goog-api-key": key }),
  },
  claude: {
    url: "https://api.anthropic.com/v1/models",
    headers: key => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
  },
};

export async function probeAiProvider(
  input: AiProviderProbeInput,
  request: typeof fetch = fetch,
): Promise<AiProviderProbeResult> {
  const provider = PROVIDERS[input.providerType];
  if (!provider) return { verified: false, code: "UNSUPPORTED_PROVIDER" };

  try {
    const response = await request(provider.url, {
      method: "GET",
      headers: { Accept: "application/json", ...provider.headers(input.apiKey) },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) return { verified: false, code: "AUTH_FAILED" };
    if (response.status === 429) return { verified: false, code: "RATE_LIMITED" };
    if (!response.ok) return { verified: false, code: "PROVIDER_UNAVAILABLE" };
    await response.json();
    return { verified: true, code: "ACTIVE" };
  } catch {
    return { verified: false, code: "PROVIDER_UNAVAILABLE" };
  }
}
