import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { generateCorrelationId } from "./errorHandler";
import { calculateAiCost } from "./aiPricing";
import { decryptSecret } from "./secretCrypto";
import { assertExternalTextAllowed } from "./privacyGate";

export type ProviderState =
  | "NOT_CONFIGURED"
  | "TESTING"
  | "ACTIVE"
  | "DEGRADED"
  | "RATE_LIMITED"
  | "AUTH_FAILED"
  | "DISABLED";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
  tenant_id?: string;
  user_id?: string;
  session_id?: string;
  agent_id?: string;
  workflow_id?: string;
  request_kind?: string;
  external_processing_approved?: boolean;
}

export interface ChatCompletionResponse {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: { role: "assistant"; content: string };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  provider_reported_cost_sar?: number;
  _hrb?: {
    provider_used: string;
    attempts: number;
    latency_ms: number;
    correlation_id: string;
    credential_source?: "tenant_registry" | "legacy_env" | "n8n";
  };
}

interface CircuitBreakerState {
  failures: number;
  lastFailure: number;
  state: "CLOSED" | "OPEN" | "HALF_OPEN";
}

interface ResolvedProviderCredential {
  name: "openai" | "deepseek" | "gemini";
  key: string;
  endpoint: string;
  model?: string;
  source: "tenant_registry" | "legacy_env";
}

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_TIMEOUT_MS = 60_000;
/** Configuration is not a successful health check. No implicit external destination. */
export function getN8nRouterUrl(): string | undefined {
  return process.env.HRB_N8N_AI_ROUTER_URL?.trim() || undefined;
}
const circuitBreakers = new Map<string, CircuitBreakerState>();
const providerStates = new Map<
  string,
  { state: ProviderState; lastChecked: number }
>();

function getCircuitBreaker(provider: string): CircuitBreakerState {
  if (!circuitBreakers.has(provider)) {
    circuitBreakers.set(provider, {
      failures: 0,
      lastFailure: 0,
      state: "CLOSED",
    });
  }
  return circuitBreakers.get(provider)!;
}

function recordSuccess(provider: string) {
  const cb = getCircuitBreaker(provider);
  cb.failures = 0;
  cb.state = "CLOSED";
}

function recordFailure(provider: string) {
  const cb = getCircuitBreaker(provider);
  cb.failures += 1;
  cb.lastFailure = Date.now();
  if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) cb.state = "OPEN";
}

function isCircuitOpen(provider: string) {
  const cb = getCircuitBreaker(provider);
  if (cb.state !== "OPEN") return false;
  if (Date.now() - cb.lastFailure > CIRCUIT_BREAKER_TIMEOUT_MS) {
    cb.state = "HALF_OPEN";
    return false;
  }
  return true;
}

export function getProviderState(provider: string): ProviderState {
  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true") {
    return "DISABLED";
  }
  return providerStates.get(provider)?.state ?? "NOT_CONFIGURED";
}

export function setProviderState(provider: string, state: ProviderState) {
  providerStates.set(provider, { state, lastChecked: Date.now() });
}

function latestUserMessage(request: ChatCompletionRequest): string {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    const message = request.messages[index];
    if (message?.role === "user") return message.content.trim();
  }
  return "";
}

function numberFrom(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function providerDefaultEndpoint(provider: "openai" | "deepseek") {
  return provider === "openai"
    ? "https://api.openai.com/v1/chat/completions"
    : "https://api.deepseek.com/v1/chat/completions";
}

function normalizeChatEndpoint(
  provider: "openai" | "deepseek",
  configured: string | null | undefined,
) {
  const raw = configured?.trim();
  if (!raw) return providerDefaultEndpoint(provider);
  if (/\/chat\/completions\/?$/i.test(raw)) return raw.replace(/\/$/, "");
  return `${raw.replace(/\/$/, "")}/chat/completions`;
}

/**
 * Canonical secret broker for model providers.
 * Tenant-scoped encrypted `ai_providers` is authoritative. Environment keys are
 * accepted only when an explicit migration fallback is enabled.
 */
async function resolveProviderCredential(
  tenantId: string | undefined,
  provider: "openai" | "deepseek",
): Promise<ResolvedProviderCredential | null> {
  if (tenantId) {
    try {
      const db = await getDb();
      if (db) {
        const result = await db.execute(sql`
          SELECT api_key_encrypted, api_endpoint, model_name
          FROM ai_providers
          WHERE tenant_id = ${tenantId}
            AND provider_type = ${provider}
            AND is_active = true
            AND api_key_encrypted IS NOT NULL
          ORDER BY is_default DESC, id ASC
          LIMIT 1
        `);
        const row = result.rows[0] as
          | {
              api_key_encrypted?: string | null;
              api_endpoint?: string | null;
              model_name?: string | null;
            }
          | undefined;
        if (row?.api_key_encrypted) {
          try {
            const key = decryptSecret(row.api_key_encrypted).trim();
            if (key) {
              return {
                name: provider,
                key,
                endpoint: normalizeChatEndpoint(provider, row.api_endpoint),
                model: row.model_name?.trim() || undefined,
                source: "tenant_registry",
              };
            }
          } catch {
            setProviderState(provider, "AUTH_FAILED");
            return null;
          }
        }
      }
    } catch {
      setProviderState(provider, "DEGRADED");
    }
  }

  if (process.env.HRB_AI_LEGACY_ENV_FALLBACK !== "true") return null;
  const key =
    provider === "openai"
      ? process.env.OPENAI_API_KEY?.trim()
      : process.env.DEEPSEEK_API_KEY?.trim();
  if (!key) return null;
  return {
    name: provider,
    key,
    endpoint: providerDefaultEndpoint(provider),
    model:
      provider === "openai"
        ? process.env.HRB_OPENAI_CHAT_MODEL?.trim()
        : process.env.HRB_DEEPSEEK_CHAT_MODEL?.trim(),
    source: "legacy_env",
  };
}

// https://ai.google.dev/gemini-api/docs/openai
// Keep the destination fixed even if the registry contains a custom URL.
const GEMINI_CHAT_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

async function resolveGeminiCredential(
  request: ChatCompletionRequest,
): Promise<ResolvedProviderCredential | null> {
  const tenantId = request.tenant_id?.trim();
  if (
    process.env.HRB_GEMINI_CHAT_ENABLED !== "true" ||
    !tenantId || tenantId !== request.tenant_id || !request.user_id?.trim() ||
    request.messages.some(({ role, content }) =>
      !["assistant", "system", "user"].includes(role) || typeof content !== "string"
    ) || !latestUserMessage(request)
  ) return null;

  try {
    const db = await getDb();
    if (!db) return null;
    // A disabled or unreadable tenant entry must never fall through to a
    // shared key. Look for an explicit disable even when no row is active.
    const result = await db.execute(sql`
      SELECT is_active, api_key_encrypted, model_name
      FROM ai_providers
      WHERE tenant_id = ${tenantId} AND provider_type = 'gemini'
      ORDER BY is_active DESC, is_default DESC, id ASC
      LIMIT 1
    `);
    const row = result.rows[0] as {
      is_active: boolean;
      api_key_encrypted: string | null;
      model_name: string | null;
    } | undefined;
    const model = row?.model_name?.trim() || process.env.HRB_GEMINI_CHAT_MODEL?.trim() || "gemini-helium";
    if (!/^gemini-[a-z0-9._-]{1,120}$/i.test(model) ||
        (request.model && request.model !== model)) return null;
    let key: string | undefined;
    if (row) {
      if (row.is_active !== true || !row.api_key_encrypted) return null;
      key = decryptSecret(row.api_key_encrypted).trim();
    } else {
      if (process.env.HRB_AI_LEGACY_ENV_FALLBACK !== "true" ||
          process.env.HRB_GEMINI_TENANT_ID?.trim() !== tenantId) return null;
      key = process.env.GEMINI_API_KEY?.trim();
    }
    if (!key) return null;
    return {
      name: "gemini", key, endpoint: GEMINI_CHAT_URL, model,
      source: row ? "tenant_registry" : "legacy_env",
    };
  } catch {
    return null;
  }
}

async function recordUsage(input: {
  request: ChatCompletionRequest;
  provider: string;
  model: string;
  usage?: ChatCompletionResponse["usage"];
  reportedCostSar?: number;
  latencyMs: number;
  correlationId: string;
  status: "success" | "failed";
}) {
  const tenantId = input.request.tenant_id?.trim();
  if (!tenantId) return;
  try {
    const db = await getDb();
    if (!db) return;
    let providerId: number | null = null;
    let pricing: Record<string, unknown> = {};
    if (input.provider === "openai" || input.provider === "deepseek" || input.provider === "gemini") {
      const match = await db.execute(sql`
        SELECT id, pricing_mode, cost_per_1k_tokens, cost_per_request_sar,
               cost_per_minute_sar, input_cost_per_1m_tokens_sar,
               output_cost_per_1m_tokens_sar
        FROM ai_providers
        WHERE tenant_id = ${tenantId}
          AND provider_type = ${input.provider}
          ${input.provider === "gemini" ? sql`AND is_active = true` : sql``}
        ORDER BY is_default DESC, is_active DESC, id ASC
        LIMIT 1
      `);
      const row = match.rows[0] as Record<string, unknown> | undefined;
      providerId = row?.id ? Number(row.id) : null;
      pricing = row ?? {};
    }
    const prompt = numberFrom(input.usage?.prompt_tokens);
    const completion = numberFrom(input.usage?.completion_tokens);
    const total = numberFrom(input.usage?.total_tokens) || prompt + completion;
    const cost = calculateAiCost(
      {
        pricingMode: pricing.pricing_mode as string | undefined,
        costPer1kTokens: pricing.cost_per_1k_tokens as number | string | undefined,
        costPerRequestSar: pricing.cost_per_request_sar as number | string | undefined,
        costPerMinuteSar: pricing.cost_per_minute_sar as number | string | undefined,
        inputCostPer1mTokensSar:
          pricing.input_cost_per_1m_tokens_sar as number | string | undefined,
        outputCostPer1mTokensSar:
          pricing.output_cost_per_1m_tokens_sar as number | string | undefined,
      },
      {
        promptTokens: prompt,
        completionTokens: completion,
        totalTokens: total,
        requestCount: input.status === "success" ? 1 : 0,
        reportedCostSar: input.reportedCostSar,
      },
    );
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, provider_name, model_id, prompt_tokens,
         completion_tokens, total_tokens, latency_ms, cost_sar, status,
         user_id, session_id, agent_id, workflow_id, correlation_id,
         request_kind, billing_unit, billable_quantity, cost_source, created_at)
      VALUES
        (${tenantId}, ${providerId}, ${input.provider}, ${input.model}, ${prompt},
         ${completion}, ${total}, ${input.latencyMs}, ${cost.costSar}, ${input.status},
         ${input.request.user_id ?? null}, ${input.request.session_id ?? null},
         ${input.request.agent_id ?? null}, ${input.request.workflow_id ?? null},
         ${input.correlationId}, ${input.request.request_kind ?? "chat_completion"},
         ${cost.billingUnit}, ${cost.billableQuantity}, ${cost.costSource}, NOW())
    `);
    if (providerId) {
      await db.execute(sql`
        UPDATE ai_providers
        SET total_requests = COALESCE(total_requests, 0) + 1,
            monthly_spent_sar = COALESCE(monthly_spent_sar, 0) + ${cost.costSar},
            updated_at = NOW()
        WHERE id = ${providerId} AND tenant_id = ${tenantId}
      `);
    }
  } catch {
    // Observability failure must not expose secrets or replace a valid response.
  }
}

async function callN8nRouter(
  request: ChatCompletionRequest,
  correlationId: string,
): Promise<ChatCompletionResponse> {
  const provider = "n8n";
  const routerUrl = getN8nRouterUrl();
  if (!routerUrl) throw new Error("NOT_CONFIGURED:n8n");
  if (isCircuitOpen(provider)) throw new Error("CIRCUIT_OPEN:n8n");
  const task = latestUserMessage(request);
  if (!task) throw new Error("EMPTY_N8N_TASK");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    setProviderState(provider, "TESTING");
    const response = await fetch(routerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: correlationId,
        task,
        messages: request.messages,
        session_id: request.session_id,
        request_kind: request.request_kind,
        model: request.model,
        temperature: request.temperature ?? 0.3,
        max_tokens: request.max_tokens ?? 1024,
        tenant_id: request.tenant_id,
        agent_id: request.agent_id,
        workflow_id: request.workflow_id,
        data_classification: "INTERNAL_SANITIZED",
        approval_scope: "APPROVED_SANITIZED_AI_TASK",
      }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      setProviderState(provider, "AUTH_FAILED");
      recordFailure(provider);
      throw new Error("AUTH_FAILED:n8n");
    }
    if (response.status === 429) {
      setProviderState(provider, "RATE_LIMITED");
      recordFailure(provider);
      throw new Error("RATE_LIMITED:n8n");
    }
    if (!response.ok) {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error(`HTTP_${response.status}:n8n`);
    }
    const rawData: unknown = await response.json();
    // n8n may return a single-item array; only documented text fields are accepted.
    const item = Array.isArray(rawData) && rawData.length === 1 ? rawData[0] : rawData;
    const data = item && typeof item === "object" && !Array.isArray(item)
      ? item as Record<string, any>
      : {};
    const answerCandidates = [
      data.answer,
      data.claude_result,
      data.openai_result,
      data.deepseek_result,
      data.gemini_result,
      data.output,
      data.text,
    ];
    const answer = answerCandidates.find(
      (value) => typeof value === "string" && value.trim().length > 0,
    );
    if (typeof answer !== "string") {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error("INVALID_RESPONSE:n8n");
    }
    const rawUsage =
      data.usage && typeof data.usage === "object" ? data.usage : {};
    const prompt = numberFrom(rawUsage.prompt_tokens);
    const completion = numberFrom(rawUsage.completion_tokens);
    const total = numberFrom(rawUsage.total_tokens) || prompt + completion;
    recordSuccess(provider);
    setProviderState(provider, "ACTIVE");
    return {
      id: `hrb-n8n-${correlationId}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: String(data.model || "hrb-n8n-multi-provider"),
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: answer.trim() },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens: prompt,
        completion_tokens: completion,
        total_tokens: total,
      },
      provider_reported_cost_sar: numberFrom(data.cost_sar),
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error("TIMEOUT:n8n");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function callProvider(
  credential: ResolvedProviderCredential,
  request: ChatCompletionRequest,
): Promise<ChatCompletionResponse> {
  const provider = credential.name;
  const circuit = provider === "gemini" ? `gemini:${request.tenant_id}` : provider;
  if (isCircuitOpen(circuit)) throw new Error(`CIRCUIT_OPEN:${provider}`);
  const model =
    request.model ||
    credential.model ||
    (provider === "openai" ? "gpt-5-mini" : "deepseek-chat");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    setProviderState(provider, "TESTING");
    const response = await fetch(credential.endpoint, {
      method: "POST",
      ...(provider === "gemini" ? { redirect: "error" as const } : {}),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credential.key}`,
      },
      body: JSON.stringify({
        model,
        messages: provider === "gemini"
          ? request.messages.map(({ role, content }) => ({ role, content }))
          : request.messages,
        ...(provider === "gemini" && model === "gemini-helium" ? { reasoning_effort: "minimal" } : {}),
        temperature: request.temperature ?? 0.3,
        max_tokens: request.max_tokens ?? 1024,
      }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      setProviderState(provider, "AUTH_FAILED");
      recordFailure(circuit);
      throw new Error(`AUTH_FAILED:${provider}`);
    }
    if (response.status === 429) {
      setProviderState(provider, "RATE_LIMITED");
      recordFailure(circuit);
      throw new Error(`RATE_LIMITED:${provider}`);
    }
    if (!response.ok) {
      setProviderState(provider, "DEGRADED");
      recordFailure(circuit);
      throw new Error(`HTTP_${response.status}:${provider}`);
    }
    const data = (await response.json()) as ChatCompletionResponse;
    if (provider === "gemini") {
      const reply = data?.choices?.[0]?.message;
      if (reply?.role !== "assistant" || typeof reply.content !== "string" || !reply.content.trim()) {
        setProviderState(provider, "DEGRADED");
        recordFailure(circuit);
        throw new Error("INVALID_RESPONSE:gemini");
      }
    }
    recordSuccess(circuit);
    setProviderState(provider, "ACTIVE");
    return data;
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      setProviderState(provider, "DEGRADED");
      recordFailure(circuit);
      throw new Error(`TIMEOUT:${provider}`);
    }
    if (provider === "gemini" && getProviderState(provider) === "TESTING") {
      setProviderState(provider, "DEGRADED");
      recordFailure(circuit);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function hrbChatCompletion(
  request: ChatCompletionRequest,
): Promise<
  ChatCompletionResponse & {
    _hrb: NonNullable<ChatCompletionResponse["_hrb"]>;
  }
> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    request.external_processing_approved !== true
  ) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }

  // Screen the full transport, including server-generated system context, before
  // either n8n or direct-provider failover. Approval never bypasses privacy.
  assertExternalTextAllowed(request.messages.map((message) => message.content).join("\n"), true);

  let attempts = 0;
  try {
    attempts += 1;
    const routed = await callN8nRouter(request, correlationId);
    const latency = Date.now() - startedAt;
    await recordUsage({
      request,
      provider: "n8n-router",
      model: routed.model,
      usage: routed.usage,
      reportedCostSar: routed.provider_reported_cost_sar,
      latencyMs: latency,
      correlationId,
      status: "success",
    });
    return {
      ...routed,
      _hrb: {
        provider_used: "n8n-router",
        attempts,
        latency_ms: latency,
        correlation_id: correlationId,
        credential_source: "n8n",
      },
    };
  } catch {
    // Provider availability may fail over; privacy/approval gates never do.
  }

  const providers: ResolvedProviderCredential[] = [];
  for (const name of ["openai", "deepseek"] as const) {
    const credential = await resolveProviderCredential(request.tenant_id, name);
    if (credential) providers.push(credential);
  }
  const gemini = await resolveGeminiCredential(request);
  if (gemini) providers.push(gemini);
  if (providers.length === 0) {
    await recordUsage({
      request,
      provider: "unavailable",
      model: request.model ?? "unknown",
      latencyMs: Date.now() - startedAt,
      correlationId,
      status: "failed",
    });
    throw new Error(`AI_NOT_CONFIGURED:${correlationId}`);
  }

  for (const provider of providers) {
    const limit = provider.name === "gemini" ? 1 : 3;
    for (let attempt = 1; attempt <= limit; attempt += 1) {
      attempts += 1;
      try {
        if (attempt > 1) {
          await new Promise((resolve) =>
            setTimeout(resolve, (attempt - 1) * 1000),
          );
        }
        const result = await callProvider(provider, request);
        const latency = Date.now() - startedAt;
        await recordUsage({
          request,
          provider: provider.name,
          model: result.model,
          usage: result.usage,
          reportedCostSar: result.provider_reported_cost_sar,
          latencyMs: latency,
          correlationId,
          status: "success",
        });
        return {
          ...result,
          _hrb: {
            provider_used: provider.name,
            attempts,
            latency_ms: latency,
            correlation_id: correlationId,
            credential_source: provider.source,
          },
        };
      } catch (error) {
        const message = String((error as Error).message ?? "");
        if (
          message.startsWith("AUTH_FAILED:") ||
          message.startsWith("CIRCUIT_OPEN:")
        ) {
          break;
        }
      }
    }
  }

  await recordUsage({
    request,
    provider: "unavailable",
    model: request.model ?? "unknown",
    latencyMs: Date.now() - startedAt,
    correlationId,
    status: "failed",
  });
  throw new Error(`AI_UNAVAILABLE:${correlationId}`);
}

export function aiErrorToArabic(error: unknown): {
  message: string;
  correlation_id: string;
} {
  const raw = String((error as Error)?.message ?? "");
  const correlationId = raw.includes(":")
    ? raw.split(":").pop() || generateCorrelationId()
    : generateCorrelationId();
  return {
    message: "خدمة الذكاء الاصطناعي غير متاحة حالياً، يرجى المحاولة لاحقاً.",
    correlation_id: correlationId,
  };
}
