import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { generateCorrelationId } from "./errorHandler";
import {
  calculateAiCost,
  type AiCostResult,
  type AiProviderPricing,
} from "./aiPricing";
import { decryptSecret } from "./secretCrypto";

export type HrbMediaContent =
  | { type: "text"; text: string }
  | {
      type: "image_url";
      image_url: { url: string; detail?: "auto" | "low" | "high" };
    }
  | {
      type: "file_url";
      file_url: { url: string; mime_type?: string };
    };

export interface HrbMediaRequest {
  tenantId: string;
  userId?: string;
  agentId?: string;
  workflowId?: string;
  requestKind?: string;
  model?: string;
  messages: Array<{
    role: "system" | "user" | "assistant" | "tool" | "function";
    content: string | HrbMediaContent[];
    name?: string;
    tool_call_id?: string;
  }>;
  maxTokens?: number;
  temperature?: number;
  externalProcessingApproved: true;
}

export interface HrbMediaResponse {
  content: string;
  provider: "openai";
  model: string;
  correlationId: string;
  latencyMs: number;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface HrbCompatibleRequest {
  tenantId: string;
  userId?: string;
  agentId?: string;
  workflowId?: string;
  requestKind?: string;
  externalProcessingApproved: true;
  payload: Record<string, unknown>;
}

export interface HrbCompatibleResponse {
  data: unknown;
  provider: "openai";
  model: string;
  correlationId: string;
  latencyMs: number;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

type ProviderRecord = AiProviderPricing & {
  id: number;
  key: string;
  endpoint: string;
  configuredEndpoint?: string | null;
  model: string;
};

function numberFrom(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function chatEndpoint(configured: string | null | undefined) {
  const raw = configured?.trim();
  if (!raw) return "https://api.openai.com/v1/chat/completions";
  if (/\/chat\/completions\/?$/i.test(raw)) return raw.replace(/\/$/, "");
  return `${raw.replace(/\/$/, "")}/chat/completions`;
}

function modelsEndpoint(configured: string | null | undefined) {
  const raw = configured?.trim();
  if (!raw) return "https://api.openai.com/v1/models";
  const normalized = raw
    .replace(/\/$/, "")
    .replace(/\/chat\/completions$/i, "");
  return `${normalized}/models`;
}

async function resolveProvider(
  tenantId: string,
  correlationId: string,
): Promise<ProviderRecord> {
  const db = await getDb();
  if (!db) throw new Error(`AI_DATABASE_UNAVAILABLE:${correlationId}`);
  const result = await db.execute(sql`
    SELECT id, api_key_encrypted, api_endpoint, model_name,
           pricing_mode, cost_per_1k_tokens, cost_per_request_sar,
           cost_per_minute_sar, input_cost_per_1m_tokens_sar,
           output_cost_per_1m_tokens_sar
    FROM ai_providers
    WHERE tenant_id = ${tenantId}
      AND provider_type = 'openai'
      AND is_active = true
      AND api_key_encrypted IS NOT NULL
    ORDER BY is_default DESC, id ASC
    LIMIT 1
  `);
  const row = result.rows[0] as
    | {
        id?: number | string;
        api_key_encrypted?: string | null;
        api_endpoint?: string | null;
        model_name?: string | null;
        pricing_mode?: string | null;
        cost_per_1k_tokens?: number | string | null;
        cost_per_request_sar?: number | string | null;
        cost_per_minute_sar?: number | string | null;
        input_cost_per_1m_tokens_sar?: number | string | null;
        output_cost_per_1m_tokens_sar?: number | string | null;
      }
    | undefined;
  if (!row?.id || !row.api_key_encrypted) {
    throw new Error(`AI_MEDIA_PROVIDER_NOT_CONFIGURED:${correlationId}`);
  }

  let key: string;
  try {
    key = decryptSecret(row.api_key_encrypted).trim();
  } catch {
    throw new Error(`AI_MEDIA_PROVIDER_SECRET_INVALID:${correlationId}`);
  }
  if (!key) throw new Error(`AI_MEDIA_PROVIDER_SECRET_INVALID:${correlationId}`);
  return {
    id: Number(row.id),
    key,
    endpoint: chatEndpoint(row.api_endpoint),
    configuredEndpoint: row.api_endpoint,
    model: row.model_name?.trim() || "gpt-4o-mini",
    pricingMode: row.pricing_mode,
    costPer1kTokens: row.cost_per_1k_tokens,
    costPerRequestSar: row.cost_per_request_sar,
    costPerMinuteSar: row.cost_per_minute_sar,
    inputCostPer1mTokensSar: row.input_cost_per_1m_tokens_sar,
    outputCostPer1mTokensSar: row.output_cost_per_1m_tokens_sar,
  };
}

async function recordAttempt(input: {
  tenantId: string;
  providerId: number;
  model: string;
  userId?: string;
  agentId?: string;
  workflowId?: string;
  requestKind?: string;
  correlationId: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost: AiCostResult;
  status: "success" | "failed";
}) {
  try {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, provider_name, model_id, prompt_tokens,
         completion_tokens, total_tokens, latency_ms, cost_sar, status,
         user_id, agent_id, workflow_id, correlation_id, request_kind,
         billing_unit, billable_quantity, cost_source, created_at)
      VALUES
        (${input.tenantId}, ${input.providerId}, 'openai', ${input.model},
         ${input.promptTokens}, ${input.completionTokens}, ${input.totalTokens},
         ${input.latencyMs}, ${input.cost.costSar}, ${input.status},
         ${input.userId ?? null}, ${input.agentId ?? null},
         ${input.workflowId ?? null}, ${input.correlationId},
         ${input.requestKind ?? "compatible_completion"}, ${input.cost.billingUnit},
         ${input.cost.billableQuantity}, ${input.cost.costSource}, NOW())
    `);
    await db.execute(sql`
      UPDATE ai_providers
      SET total_requests = COALESCE(total_requests, 0) + 1,
          monthly_spent_sar = COALESCE(monthly_spent_sar, 0) + ${input.cost.costSar},
          updated_at = NOW()
      WHERE id = ${input.providerId} AND tenant_id = ${input.tenantId}
    `);
  } catch {
    // Telemetry never exposes a secret or replaces a valid model response.
  }
}

function assertGateway(
  request: { tenantId: string; externalProcessingApproved: true },
  correlationId: string,
) {
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    request.externalProcessingApproved !== true
  ) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }
  if (!request.tenantId.trim()) {
    throw new Error(`AI_TENANT_REQUIRED:${correlationId}`);
  }
}

/**
 * Generic OpenAI-compatible leg of the HRB gateway. Tool calls, JSON schemas,
 * reasoning payloads, images and file URLs are forwarded without exposing a key.
 */
export async function hrbOpenAICompatibleCompletion(
  request: HrbCompatibleRequest,
): Promise<HrbCompatibleResponse> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();
  assertGateway(request, correlationId);
  const tenantId = request.tenantId.trim();
  const provider = await resolveProvider(tenantId, correlationId);
  const payload = { ...request.payload };
  if (!payload.model) payload.model = provider.model;
  const model = String(payload.model || provider.model);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(provider.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      await recordAttempt({
        tenantId,
        providerId: provider.id,
        model,
        userId: request.userId,
        agentId: request.agentId,
        workflowId: request.workflowId,
        requestKind: request.requestKind,
        correlationId,
        latencyMs: Date.now() - startedAt,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        cost: calculateAiCost(provider, { requestCount: 0 }),
        status: "failed",
      });
      throw new Error(`AI_COMPAT_HTTP_${response.status}:${correlationId}`);
    }
    const data = (await response.json()) as {
      model?: string;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
      cost_sar?: number;
      [key: string]: unknown;
    };
    const promptTokens = numberFrom(data.usage?.prompt_tokens);
    const completionTokens = numberFrom(data.usage?.completion_tokens);
    const totalTokens =
      numberFrom(data.usage?.total_tokens) || promptTokens + completionTokens;
    const cost = calculateAiCost(provider, {
      promptTokens,
      completionTokens,
      totalTokens,
      requestCount: 1,
      reportedCostSar: numberFrom(data.cost_sar),
    });
    const latencyMs = Date.now() - startedAt;
    await recordAttempt({
      tenantId,
      providerId: provider.id,
      model: data.model || model,
      userId: request.userId,
      agentId: request.agentId,
      workflowId: request.workflowId,
      requestKind: request.requestKind,
      correlationId,
      latencyMs,
      promptTokens,
      completionTokens,
      totalTokens,
      cost,
      status: "success",
    });
    return {
      data,
      provider: "openai",
      model: data.model || model,
      correlationId,
      latencyMs,
      usage: { promptTokens, completionTokens, totalTokens },
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error(`AI_COMPAT_TIMEOUT:${correlationId}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function hrbMediaCompletion(
  request: HrbMediaRequest,
): Promise<HrbMediaResponse> {
  const compatible = await hrbOpenAICompatibleCompletion({
    tenantId: request.tenantId,
    userId: request.userId,
    agentId: request.agentId,
    workflowId: request.workflowId,
    requestKind: request.requestKind ?? "multimodal_completion",
    externalProcessingApproved: request.externalProcessingApproved,
    payload: {
      model: request.model,
      messages: request.messages,
      max_tokens: request.maxTokens ?? 2_000,
      temperature: request.temperature ?? 0.2,
    },
  });
  const data = compatible.data as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error(`AI_MEDIA_INVALID_RESPONSE:${compatible.correlationId}`);
  }
  return { ...compatible, content };
}

export async function hrbListOpenAIModels(request: {
  tenantId: string;
  userId?: string;
  externalProcessingApproved: true;
}): Promise<unknown> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();
  assertGateway(request, correlationId);
  const tenantId = request.tenantId.trim();
  const provider = await resolveProvider(tenantId, correlationId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(modelsEndpoint(provider.configuredEndpoint), {
      headers: { Authorization: `Bearer ${provider.key}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`AI_MODELS_HTTP_${response.status}:${correlationId}`);
    }
    const data = await response.json();
    await recordAttempt({
      tenantId,
      providerId: provider.id,
      model: "_models_",
      userId: request.userId,
      requestKind: "list_models",
      correlationId,
      latencyMs: Date.now() - startedAt,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      cost: {
        billingUnit: "request",
        billableQuantity: 0,
        costSar: 0,
        costSource: "configured_estimate",
      },
      status: "success",
    });
    return data;
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error(`AI_MODELS_TIMEOUT:${correlationId}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
