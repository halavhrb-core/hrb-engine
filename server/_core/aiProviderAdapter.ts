import { generateCorrelationId } from "./errorHandler";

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
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  _hrb?: {
    provider_used: string;
    attempts: number;
    latency_ms: number;
    correlation_id: string;
  };
}

interface CircuitBreakerState {
  failures: number;
  lastFailure: number;
  state: "CLOSED" | "OPEN" | "HALF_OPEN";
}

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_TIMEOUT_MS = 60_000;
const N8N_ROUTER_URL = process.env.HRB_N8N_AI_ROUTER_URL?.trim()
  || "https://hrb-smart-business-house.app.n8n.cloud/webhook/hrb-ai-task-router";
const circuitBreakers = new Map<string, CircuitBreakerState>();
const providerStates = new Map<string, { state: ProviderState; lastChecked: number }>();

function getCircuitBreaker(provider: string): CircuitBreakerState {
  if (!circuitBreakers.has(provider)) {
    circuitBreakers.set(provider, { failures: 0, lastFailure: 0, state: "CLOSED" });
  }
  return circuitBreakers.get(provider)!;
}

function recordSuccess(provider: string): void {
  const cb = getCircuitBreaker(provider);
  cb.failures = 0;
  cb.state = "CLOSED";
}

function recordFailure(provider: string): void {
  const cb = getCircuitBreaker(provider);
  cb.failures += 1;
  cb.lastFailure = Date.now();
  if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) cb.state = "OPEN";
}

function isCircuitOpen(provider: string): boolean {
  const cb = getCircuitBreaker(provider);
  if (cb.state !== "OPEN") return false;
  if (Date.now() - cb.lastFailure > CIRCUIT_BREAKER_TIMEOUT_MS) {
    cb.state = "HALF_OPEN";
    return false;
  }
  return true;
}

export function getProviderState(provider: string): ProviderState {
  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true") return "DISABLED";
  return providerStates.get(provider)?.state ?? "NOT_CONFIGURED";
}

export function setProviderState(provider: string, state: ProviderState): void {
  providerStates.set(provider, { state, lastChecked: Date.now() });
}

function latestUserMessage(request: ChatCompletionRequest): string {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    const message = request.messages[index];
    if (message?.role === "user") return message.content.trim();
  }
  return "";
}

async function callN8nRouter(
  request: ChatCompletionRequest,
  correlationId: string,
): Promise<ChatCompletionResponse> {
  const provider = "n8n";
  if (isCircuitOpen(provider)) throw new Error("CIRCUIT_OPEN:n8n");
  const task = latestUserMessage(request);
  if (!task) throw new Error("EMPTY_N8N_TASK");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    setProviderState(provider, "TESTING");
    const response = await fetch(N8N_ROUTER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: correlationId,
        task,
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

    const data = await response.json() as Record<string, unknown>;
    const answerCandidates = [data.answer, data.claude_result, data.openai_result, data.deepseek_result];
    const answer = answerCandidates.find(value => typeof value === "string" && value.trim().length > 0);
    if (typeof answer !== "string") {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error("INVALID_RESPONSE:n8n");
    }

    recordSuccess(provider);
    setProviderState(provider, "ACTIVE");
    return {
      id: `hrb-n8n-${correlationId}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: "hrb-n8n-multi-provider",
      choices: [{ index: 0, message: { role: "assistant", content: answer.trim() }, finish_reason: "stop" }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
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
  provider: "openai" | "deepseek",
  apiKey: string,
  request: ChatCompletionRequest,
): Promise<ChatCompletionResponse> {
  if (isCircuitOpen(provider)) throw new Error(`CIRCUIT_OPEN:${provider}`);

  const baseUrl = provider === "openai" ? "https://api.openai.com/v1" : "https://api.deepseek.com/v1";
  const model = provider === "openai"
    ? (request.model ?? process.env.HRB_OPENAI_CHAT_MODEL ?? "gpt-5-mini")
    : (process.env.HRB_DEEPSEEK_CHAT_MODEL ?? "deepseek-chat");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    setProviderState(provider, "TESTING");
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: request.messages,
        temperature: request.temperature ?? 0.3,
        max_tokens: request.max_tokens ?? 1024,
      }),
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      setProviderState(provider, "AUTH_FAILED");
      recordFailure(provider);
      throw new Error(`AUTH_FAILED:${provider}`);
    }
    if (response.status === 429) {
      setProviderState(provider, "RATE_LIMITED");
      recordFailure(provider);
      throw new Error(`RATE_LIMITED:${provider}`);
    }
    if (!response.ok) {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error(`HTTP_${response.status}:${provider}`);
    }

    const data = await response.json() as ChatCompletionResponse;
    recordSuccess(provider);
    setProviderState(provider, "ACTIVE");
    return data;
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      setProviderState(provider, "DEGRADED");
      recordFailure(provider);
      throw new Error(`TIMEOUT:${provider}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function hrbChatCompletion(
  request: ChatCompletionRequest,
): Promise<ChatCompletionResponse & { _hrb: NonNullable<ChatCompletionResponse["_hrb"]> }> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();

  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" || request.external_processing_approved !== true) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }

  let attempts = 0;
  try {
    attempts += 1;
    const routed = await callN8nRouter(request, correlationId);
    return {
      ...routed,
      _hrb: {
        provider_used: "n8n-router",
        attempts,
        latency_ms: Date.now() - startedAt,
        correlation_id: correlationId,
      },
    };
  } catch {
    // Fail closed on privacy upstream, but fail over on provider/router availability.
  }

  const providers: Array<{ name: "openai" | "deepseek"; key: string }> = [];
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (openaiKey) providers.push({ name: "openai", key: openaiKey });
  if (deepseekKey) providers.push({ name: "deepseek", key: deepseekKey });
  if (providers.length === 0) throw new Error(`AI_NOT_CONFIGURED:${correlationId}`);

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      attempts += 1;
      try {
        if (attempt > 1) await new Promise(resolve => setTimeout(resolve, (attempt - 1) * 1000));
        const result = await callProvider(provider.name, provider.key, request);
        return {
          ...result,
          _hrb: {
            provider_used: provider.name,
            attempts,
            latency_ms: Date.now() - startedAt,
            correlation_id: correlationId,
          },
        };
      } catch (error) {
        const message = String((error as Error).message ?? "");
        if (message.startsWith("AUTH_FAILED:") || message.startsWith("CIRCUIT_OPEN:")) break;
      }
    }
  }

  throw new Error(`AI_UNAVAILABLE:${correlationId}`);
}

export function aiErrorToArabic(error: unknown): { message: string; correlation_id: string } {
  const raw = String((error as Error)?.message ?? "");
  const correlationId = raw.includes(":") ? raw.split(":").pop() || generateCorrelationId() : generateCorrelationId();
  return {
    message: "خدمة الذكاء الاصطناعي غير متاحة حالياً، يرجى المحاولة لاحقاً.",
    correlation_id: correlationId,
  };
}
