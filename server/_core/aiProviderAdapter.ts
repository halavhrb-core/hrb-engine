import { sql } from "drizzle-orm";
import { generateCorrelationId } from "./errorHandler";
import { getDb } from "../db";

export type ProviderState = "NOT_CONFIGURED" | "TESTING" | "ACTIVE" | "DEGRADED" | "RATE_LIMITED" | "AUTH_FAILED" | "DISABLED";
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }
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
  choices: Array<{ index: number; message: { role: "assistant"; content: string }; finish_reason: string }>;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  _hrb?: { provider_used: string; attempts: number; latency_ms: number; correlation_id: string };
}

interface CircuitBreakerState { failures: number; lastFailure: number; state: "CLOSED" | "OPEN" | "HALF_OPEN" }
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_TIMEOUT_MS = 60_000;
const N8N_ROUTER_URL = process.env.HRB_N8N_AI_ROUTER_URL?.trim() || "https://hrb-smart-business-house.app.n8n.cloud/webhook/hrb-ai-task-router";
const circuitBreakers = new Map<string, CircuitBreakerState>();
const providerStates = new Map<string, { state: ProviderState; lastChecked: number }>();

function getCircuitBreaker(provider: string): CircuitBreakerState {
  if (!circuitBreakers.has(provider)) circuitBreakers.set(provider, { failures: 0, lastFailure: 0, state: "CLOSED" });
  return circuitBreakers.get(provider)!;
}
function recordSuccess(provider: string) { const cb = getCircuitBreaker(provider); cb.failures = 0; cb.state = "CLOSED"; }
function recordFailure(provider: string) { const cb = getCircuitBreaker(provider); cb.failures += 1; cb.lastFailure = Date.now(); if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) cb.state = "OPEN"; }
function isCircuitOpen(provider: string) {
  const cb = getCircuitBreaker(provider);
  if (cb.state !== "OPEN") return false;
  if (Date.now() - cb.lastFailure > CIRCUIT_BREAKER_TIMEOUT_MS) { cb.state = "HALF_OPEN"; return false; }
  return true;
}
export function getProviderState(provider: string): ProviderState {
  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true") return "DISABLED";
  return providerStates.get(provider)?.state ?? "NOT_CONFIGURED";
}
export function setProviderState(provider: string, state: ProviderState) { providerStates.set(provider, { state, lastChecked: Date.now() }); }
function latestUserMessage(request: ChatCompletionRequest): string {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) if (request.messages[index]?.role === "user") return request.messages[index].content.trim();
  return "";
}
function numberFrom(value: unknown): number { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : 0; }

async function recordUsage(input: {
  request: ChatCompletionRequest;
  provider: string;
  model: string;
  usage?: ChatCompletionResponse["usage"];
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
    let costPer1k = 0;
    if (input.provider === "openai" || input.provider === "deepseek") {
      const match = await db.execute(sql`
        SELECT id, cost_per_1k_tokens
        FROM ai_providers
        WHERE tenant_id = ${tenantId} AND provider_type = ${input.provider}
        ORDER BY is_default DESC, is_active DESC, id ASC
        LIMIT 1
      `);
      const row = match.rows[0] as any;
      providerId = row?.id ? Number(row.id) : null;
      costPer1k = numberFrom(row?.cost_per_1k_tokens);
    }
    const prompt = numberFrom(input.usage?.prompt_tokens);
    const completion = numberFrom(input.usage?.completion_tokens);
    const total = numberFrom(input.usage?.total_tokens) || prompt + completion;
    const costSar = (total / 1000) * costPer1k;
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, provider_name, model_id, prompt_tokens,
         completion_tokens, total_tokens, latency_ms, cost_sar, status,
         user_id, session_id, agent_id, workflow_id, correlation_id,
         request_kind, created_at)
      VALUES
        (${tenantId}, ${providerId}, ${input.provider}, ${input.model}, ${prompt},
         ${completion}, ${total}, ${input.latencyMs}, ${costSar}, ${input.status},
         ${input.request.user_id ?? null}, ${input.request.session_id ?? null},
         ${input.request.agent_id ?? null}, ${input.request.workflow_id ?? null},
         ${input.correlationId}, ${input.request.request_kind ?? "chat_completion"}, NOW())
    `);
    if (providerId) {
      await db.execute(sql`
        UPDATE ai_providers
        SET total_requests = COALESCE(total_requests, 0) + 1,
            monthly_spent_sar = COALESCE(monthly_spent_sar, 0) + ${costSar},
            updated_at = NOW()
        WHERE id = ${providerId} AND tenant_id = ${tenantId}
      `);
    }
  } catch {
    // Observability must never expose secrets or convert an otherwise valid AI
    // response into a user-facing failure. The control plane will show missing
    // ledger data as unavailable instead of inventing a cost.
  }
}

async function callN8nRouter(request: ChatCompletionRequest, correlationId: string): Promise<ChatCompletionResponse> {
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
        tenant_id: request.tenant_id,
        agent_id: request.agent_id,
        workflow_id: request.workflow_id,
        data_classification: "INTERNAL_SANITIZED",
        approval_scope: "APPROVED_SANITIZED_AI_TASK",
      }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) { setProviderState(provider, "AUTH_FAILED"); recordFailure(provider); throw new Error("AUTH_FAILED:n8n"); }
    if (response.status === 429) { setProviderState(provider, "RATE_LIMITED"); recordFailure(provider); throw new Error("RATE_LIMITED:n8n"); }
    if (!response.ok) { setProviderState(provider, "DEGRADED"); recordFailure(provider); throw new Error(`HTTP_${response.status}:n8n`); }
    const data = await response.json() as Record<string, any>;
    const answerCandidates = [data.answer, data.claude_result, data.openai_result, data.deepseek_result];
    const answer = answerCandidates.find(value => typeof value === "string" && value.trim().length > 0);
    if (typeof answer !== "string") { setProviderState(provider, "DEGRADED"); recordFailure(provider); throw new Error("INVALID_RESPONSE:n8n"); }
    const rawUsage = data.usage && typeof data.usage === "object" ? data.usage : {};
    const prompt = numberFrom(rawUsage.prompt_tokens);
    const completion = numberFrom(rawUsage.completion_tokens);
    const total = numberFrom(rawUsage.total_tokens) || prompt + completion;
    recordSuccess(provider); setProviderState(provider, "ACTIVE");
    return { id: `hrb-n8n-${correlationId}`, object: "chat.completion", created: Math.floor(Date.now() / 1000), model: String(data.model || "hrb-n8n-multi-provider"), choices: [{ index: 0, message: { role: "assistant", content: answer.trim() }, finish_reason: "stop" }], usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: total } };
  } catch (error) {
    if ((error as Error).name === "AbortError") { setProviderState(provider, "DEGRADED"); recordFailure(provider); throw new Error("TIMEOUT:n8n"); }
    throw error;
  } finally { clearTimeout(timeout); }
}

async function callProvider(provider: "openai" | "deepseek", apiKey: string, request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
  if (isCircuitOpen(provider)) throw new Error(`CIRCUIT_OPEN:${provider}`);
  const baseUrl = provider === "openai" ? "https://api.openai.com/v1" : "https://api.deepseek.com/v1";
  const model = provider === "openai" ? (request.model ?? process.env.HRB_OPENAI_CHAT_MODEL ?? "gpt-5-mini") : (process.env.HRB_DEEPSEEK_CHAT_MODEL ?? "deepseek-chat");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    setProviderState(provider, "TESTING");
    const response = await fetch(`${baseUrl}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model, messages: request.messages, temperature: request.temperature ?? 0.3, max_tokens: request.max_tokens ?? 1024 }), signal: controller.signal });
    if (response.status === 401 || response.status === 403) { setProviderState(provider, "AUTH_FAILED"); recordFailure(provider); throw new Error(`AUTH_FAILED:${provider}`); }
    if (response.status === 429) { setProviderState(provider, "RATE_LIMITED"); recordFailure(provider); throw new Error(`RATE_LIMITED:${provider}`); }
    if (!response.ok) { setProviderState(provider, "DEGRADED"); recordFailure(provider); throw new Error(`HTTP_${response.status}:${provider}`); }
    const data = await response.json() as ChatCompletionResponse;
    recordSuccess(provider); setProviderState(provider, "ACTIVE");
    return data;
  } catch (error) {
    if ((error as Error).name === "AbortError") { setProviderState(provider, "DEGRADED"); recordFailure(provider); throw new Error(`TIMEOUT:${provider}`); }
    throw error;
  } finally { clearTimeout(timeout); }
}

export async function hrbChatCompletion(request: ChatCompletionRequest): Promise<ChatCompletionResponse & { _hrb: NonNullable<ChatCompletionResponse["_hrb"]> }> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();
  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" || request.external_processing_approved !== true) throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  let attempts = 0;
  try {
    attempts += 1;
    const routed = await callN8nRouter(request, correlationId);
    const latency = Date.now() - startedAt;
    await recordUsage({ request, provider: "n8n-router", model: routed.model, usage: routed.usage, latencyMs: latency, correlationId, status: "success" });
    return { ...routed, _hrb: { provider_used: "n8n-router", attempts, latency_ms: latency, correlation_id: correlationId } };
  } catch {
    // Provider availability may fail over; privacy and approval gates above never do.
  }

  const providers: Array<{ name: "openai" | "deepseek"; key: string }> = [];
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (openaiKey) providers.push({ name: "openai", key: openaiKey });
  if (deepseekKey) providers.push({ name: "deepseek", key: deepseekKey });
  if (providers.length === 0) {
    await recordUsage({ request, provider: "unavailable", model: request.model ?? "unknown", latencyMs: Date.now() - startedAt, correlationId, status: "failed" });
    throw new Error(`AI_NOT_CONFIGURED:${correlationId}`);
  }

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      attempts += 1;
      try {
        if (attempt > 1) await new Promise(resolve => setTimeout(resolve, (attempt - 1) * 1000));
        const result = await callProvider(provider.name, provider.key, request);
        const latency = Date.now() - startedAt;
        await recordUsage({ request, provider: provider.name, model: result.model, usage: result.usage, latencyMs: latency, correlationId, status: "success" });
        return { ...result, _hrb: { provider_used: provider.name, attempts, latency_ms: latency, correlation_id: correlationId } };
      } catch (error) {
        const message = String((error as Error).message ?? "");
        if (message.startsWith("AUTH_FAILED:") || message.startsWith("CIRCUIT_OPEN:")) break;
      }
    }
  }
  await recordUsage({ request, provider: "unavailable", model: request.model ?? "unknown", latencyMs: Date.now() - startedAt, correlationId, status: "failed" });
  throw new Error(`AI_UNAVAILABLE:${correlationId}`);
}

export function aiErrorToArabic(error: unknown): { message: string; correlation_id: string } {
  const raw = String((error as Error)?.message ?? "");
  const correlationId = raw.includes(":") ? raw.split(":").pop() || generateCorrelationId() : generateCorrelationId();
  return { message: "خدمة الذكاء الاصطناعي غير متاحة حالياً، يرجى المحاولة لاحقاً.", correlation_id: correlationId };
}
