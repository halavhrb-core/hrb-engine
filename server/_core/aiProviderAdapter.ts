/**
 * HRB AI Provider Adapter
 * - OpenAI primary → DeepSeek fallback
 * - Circuit Breaker per provider
 * - 7 states: NOT_CONFIGURED, TESTING, ACTIVE, DEGRADED, RATE_LIMITED, AUTH_FAILED, DISABLED
 * - No secrets in logs. No provider name in client errors.
 * - OpenAI chat-completion schema always returned.
 */

import { randomUUID } from 'crypto';
import { generateCorrelationId } from './errorHandler';

// ── Types ──────────────────────────────────────────────────────────────────
export type ProviderState =
  | 'NOT_CONFIGURED'
  | 'TESTING'
  | 'ACTIVE'
  | 'DEGRADED'
  | 'RATE_LIMITED'
  | 'AUTH_FAILED'
  | 'DISABLED';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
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
}

export interface ChatCompletionResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: { role: 'assistant'; content: string };
    finish_reason: string;
  }>;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  // HRB metadata (not sent to client)
  _hrb?: {
    provider_used: string;
    attempts: number;
    latency_ms: number;
    correlation_id: string;
  };
}

// ── Circuit Breaker ────────────────────────────────────────────────────────
interface CircuitBreakerState {
  failures: number;
  lastFailure: number;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
}

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_TIMEOUT_MS = 60_000; // 1 minute
const circuitBreakers = new Map<string, CircuitBreakerState>();

function getCircuitBreaker(provider: string): CircuitBreakerState {
  if (!circuitBreakers.has(provider)) {
    circuitBreakers.set(provider, { failures: 0, lastFailure: 0, state: 'CLOSED' });
  }
  return circuitBreakers.get(provider)!;
}

function recordSuccess(provider: string): void {
  const cb = getCircuitBreaker(provider);
  cb.failures = 0;
  cb.state = 'CLOSED';
}

function recordFailure(provider: string): void {
  const cb = getCircuitBreaker(provider);
  cb.failures++;
  cb.lastFailure = Date.now();
  if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) {
    cb.state = 'OPEN';
    console.warn(`[HRB AI] Circuit OPEN for provider: ${provider}`);
  }
}

function isCircuitOpen(provider: string): boolean {
  const cb = getCircuitBreaker(provider);
  if (cb.state === 'OPEN') {
    if (Date.now() - cb.lastFailure > CIRCUIT_BREAKER_TIMEOUT_MS) {
      cb.state = 'HALF_OPEN';
      return false;
    }
    return true;
  }
  return false;
}

// ── Provider State Cache ───────────────────────────────────────────────────
const providerStates = new Map<string, { state: ProviderState; lastChecked: number }>();

export function getProviderState(provider: string): ProviderState {
  const cached = providerStates.get(provider);
  if (!cached) return 'NOT_CONFIGURED';
  return cached.state;
}

export function setProviderState(provider: string, state: ProviderState): void {
  providerStates.set(provider, { state, lastChecked: Date.now() });
}

// ── Single Provider Call ───────────────────────────────────────────────────
async function callProvider(
  provider: 'openai' | 'deepseek',
  apiKey: string,
  request: ChatCompletionRequest,
  attempt: number
): Promise<ChatCompletionResponse> {
  if (isCircuitOpen(provider)) {
    throw new Error(`CIRCUIT_OPEN:${provider}`);
  }

  const baseUrl = provider === 'openai'
    ? 'https://api.openai.com/v1'
    : 'https://api.deepseek.com/v1';

  const model = provider === 'openai'
    ? (request.model ?? 'gpt-4o-mini')
    : 'deepseek-chat';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    setProviderState(provider, 'TESTING');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: request.messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.max_tokens ?? 1024,
      }),
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403) {
      setProviderState(provider, 'AUTH_FAILED');
      recordFailure(provider);
      throw new Error(`AUTH_FAILED:${provider}`);
    }
    if (res.status === 429) {
      setProviderState(provider, 'RATE_LIMITED');
      recordFailure(provider);
      throw new Error(`RATE_LIMITED:${provider}`);
    }
    if (!res.ok) {
      setProviderState(provider, 'DEGRADED');
      recordFailure(provider);
      throw new Error(`HTTP_${res.status}:${provider}`);
    }

    const data = await res.json() as ChatCompletionResponse;
    recordSuccess(provider);
    setProviderState(provider, 'ACTIVE');
    return data;
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      setProviderState(provider, 'DEGRADED');
      recordFailure(provider);
      throw new Error(`TIMEOUT:${provider}`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

// ── Main Adapter: Retry + Fallback ─────────────────────────────────────────
export async function hrbChatCompletion(
  request: ChatCompletionRequest
): Promise<ChatCompletionResponse & { _hrb: NonNullable<ChatCompletionResponse['_hrb']> }> {
  const correlationId = generateCorrelationId();
  const startTime = Date.now();

  const openaiKey = process.env.OPENAI_API_KEY ?? '';
  const deepseekKey = process.env.DEEPSEEK_API_KEY ?? '';

  const providers: Array<{ name: 'openai' | 'deepseek'; key: string }> = [];
  if (openaiKey) providers.push({ name: 'openai', key: openaiKey });
  if (deepseekKey) providers.push({ name: 'deepseek', key: deepseekKey });

  if (providers.length === 0) {
    // Safe Arabic Fallback — لا Manus Forge في production
    const cid = correlationId;
    console.error(`[HRB AI] All providers failed [${cid}]: OpenAI+DeepSeek exhausted`);
    return {
      id: `hrb-fallback-${cid}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: 'safe-fallback',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: `خدمة الذكاء الاصطناعي غير متاحة حالياً. يرجى المحاولة لاحقاً. [${cid}]`,
        },
        finish_reason: 'stop' as const,
      }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      _hrb: { provider_used: 'safe-arabic-fallback', attempts: 0, latency_ms: Date.now() - startTime, correlation_id: cid },
    };
  }

  let totalAttempts = 0;
  let lastError: Error | null = null;

  for (const { name, key } of providers) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      totalAttempts++;
      try {
        // Exponential backoff: 0ms, 1s, 2s
        if (attempt > 1) {
          await new Promise(r => setTimeout(r, (attempt - 1) * 1000));
        }
        const result = await callProvider(name, key, request, attempt);
        const latency = Date.now() - startTime;
        // Log to server only (no secrets)
        console.info(`[HRB AI] cid=${correlationId} provider=${name} attempt=${totalAttempts} latency=${latency}ms`);
        return {
          ...result,
          _hrb: { provider_used: name, attempts: totalAttempts, latency_ms: latency, correlation_id: correlationId },
        };
      } catch (err) {
        lastError = err as Error;
        const msg = lastError.message ?? '';
        // Don't retry AUTH_FAILED or CIRCUIT_OPEN
        if (msg.startsWith('AUTH_FAILED:') || msg.startsWith('CIRCUIT_OPEN:')) break;
        console.warn(`[HRB AI] cid=${correlationId} provider=${name} attempt=${attempt} error=${msg.split(':')[0]}`);
      }
    }
  }

  // All providers failed
  const latency = Date.now() - startTime;
  console.error(`[HRB AI] cid=${correlationId} ALL_PROVIDERS_FAILED attempts=${totalAttempts} latency=${latency}ms`);
  throw new Error(`AI_UNAVAILABLE:${correlationId}`);
}

// ── Manus Forge fallback (dev/no-key environment) ──────────────────────────
async function manusForgeCall(
  request: ChatCompletionRequest,
  correlationId: string,
  startTime: number
): Promise<ChatCompletionResponse & { _hrb: NonNullable<ChatCompletionResponse['_hrb']> }> {
  const forgeUrl = process.env.BUILT_IN_FORGE_API_URL;
  const forgeKey = process.env.BUILT_IN_FORGE_API_KEY;
  if (!forgeUrl || !forgeKey) {
    throw new Error(`AI_UNAVAILABLE:${correlationId}`);
  }
  const res = await fetch(`${forgeUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${forgeKey}` },
    body: JSON.stringify({ model: 'gpt-4o-mini', messages: request.messages, max_tokens: 1024 }),
  });
  if (!res.ok) throw new Error(`AI_UNAVAILABLE:${correlationId}`);
  const data = await res.json() as ChatCompletionResponse;
  const latency = Date.now() - startTime;
  return { ...data, _hrb: { provider_used: 'manus-forge', attempts: 1, latency_ms: latency, correlation_id: correlationId } };
}

// ── Safe client error ──────────────────────────────────────────────────────
export function aiErrorToArabic(err: unknown): { message: string; correlation_id: string } {
  const msg = String((err as Error)?.message ?? '');
  const cid = msg.includes(':') ? msg.split(':').pop() ?? generateCorrelationId() : generateCorrelationId();
  return {
    message: 'خدمة الذكاء الاصطناعي غير متاحة حالياً، يرجى المحاولة لاحقاً.',
    correlation_id: cid,
  };
}
