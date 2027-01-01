import { fingerprint, sha256 } from "../fingerprint";

export interface AiProviderCheck {
  provider: "openai" | "anthropic" | "xai" | "gemini";
  status: "OK" | "BLOCKED" | "BLOCKED_MISSING_ENV" | "TIMEOUT_FALLBACK";
  connected: boolean;
  balance: number | null;
  check: "key_validity" | "blocked";
  httpStatus: number | null;
  latencyMs: number;
  reason: string | null;
  errorFingerprint: string | null;
}

export interface AiUsageReadResult {
  connectorName: "ai-usage";
  status: "OK" | "BLOCKED" | "BLOCKED_MISSING_ENV" | "TIMEOUT_FALLBACK";
  connected: boolean;
  providers: AiProviderCheck[];
  latencyMs: number;
  rawHash: string;
  errorFingerprint: string | null;
  reason: string | null;
}

type FetchLike = (url: string, init: { method: "GET"; headers: Record<string, string>; signal?: AbortSignal }) => Promise<{ status: number; text: () => Promise<string> }>;

const PROVIDERS = [
  {
    provider: "openai" as const,
    env: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/models",
    headers: (key: string) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    provider: "anthropic" as const,
    env: "ANTHROPIC_API_KEY",
    url: "https://api.anthropic.com/v1/models",
    headers: (key: string) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
  },
  {
    provider: "xai" as const,
    env: "XAI_API_KEY",
    url: "https://api.x.ai/v1/models",
    headers: (key: string) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    provider: "gemini" as const,
    env: "GEMINI_API_KEY",
    url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
    headers: (key: string) => ({ "x-goog-api-key": key }),
  },
];

function numericBalance(body: string): number | null {
  try {
    const parsed = JSON.parse(body) as { balance?: unknown; available?: unknown };
    const value = parsed.balance ?? parsed.available;
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export async function readAiUsage(options: {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
} = {}): Promise<AiUsageReadResult> {
  const env = options.env ?? process.env;
  const started = Date.now();
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const providers: AiProviderCheck[] = [];

  for (const spec of PROVIDERS) {
    const key = env[spec.env]?.trim();
    const providerStarted = Date.now();
    if (!key) {
      const reason = `BLOCKED_MISSING_ENV:${spec.env}`;
      providers.push({
        provider: spec.provider,
        status: "BLOCKED_MISSING_ENV",
        connected: false,
        balance: null,
        check: "blocked",
        httpStatus: null,
        latencyMs: Date.now() - providerStarted,
        reason,
        errorFingerprint: fingerprint(reason),
      });
      continue;
    }
    try {
      const response = await fetchImpl(spec.url, {
        method: "GET",
        headers: spec.headers(key),
        signal: options.signal,
      });
      const body = await response.text();
      if (response.status < 200 || response.status >= 300) {
        const reason = `${spec.provider}_http_${response.status}`;
        providers.push({
          provider: spec.provider,
          status: "BLOCKED",
          connected: false,
          balance: null,
          check: "blocked",
          httpStatus: response.status,
          latencyMs: Date.now() - providerStarted,
          reason,
          errorFingerprint: fingerprint(reason),
        });
        continue;
      }
      providers.push({
        provider: spec.provider,
        status: "OK",
        connected: true,
        balance: numericBalance(body),
        check: "key_validity",
        httpStatus: response.status,
        latencyMs: Date.now() - providerStarted,
        reason: null,
        errorFingerprint: null,
      });
    } catch (error) {
      const aborted = options.signal?.aborted || (error instanceof Error && error.name === "AbortError");
      const reason = aborted ? `${spec.provider}_timeout` : `${spec.provider}_network`;
      providers.push({
        provider: spec.provider,
        status: aborted ? "TIMEOUT_FALLBACK" : "BLOCKED",
        connected: false,
        balance: null,
        check: "blocked",
        httpStatus: null,
        latencyMs: Date.now() - providerStarted,
        reason,
        errorFingerprint: fingerprint(reason),
      });
    }
  }

  const blocked = providers.filter(row => row.status !== "OK");
  const status = providers.every(row => row.status === "BLOCKED_MISSING_ENV")
    ? "BLOCKED_MISSING_ENV"
    : blocked.some(row => row.status === "TIMEOUT_FALLBACK")
      ? "TIMEOUT_FALLBACK"
      : blocked.length > 0
        ? "BLOCKED"
        : "OK";
  const reason = blocked[0]?.reason ?? null;
  return {
    connectorName: "ai-usage",
    status,
    connected: providers.some(row => row.connected),
    providers,
    latencyMs: Date.now() - started,
    rawHash: sha256(JSON.stringify(providers.map(row => [row.provider, row.status, row.httpStatus]))),
    errorFingerprint: reason ? fingerprint(reason) : null,
    reason,
  };
}
