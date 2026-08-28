import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { generateCorrelationId } from "./errorHandler";
import { decryptSecret } from "./secretCrypto";

export type HrbMediaContent =
  | { type: "text"; text: string }
  | {
      type: "image_url";
      image_url: { url: string; detail?: "auto" | "low" | "high" };
    };

export interface HrbMediaRequest {
  tenantId: string;
  userId?: string;
  agentId?: string;
  workflowId?: string;
  requestKind?: string;
  model?: string;
  messages: Array<{
    role: "system" | "user" | "assistant";
    content: string | HrbMediaContent[];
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

function numberFrom(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function endpoint(configured: string | null | undefined) {
  const raw = configured?.trim();
  if (!raw) return "https://api.openai.com/v1/chat/completions";
  if (/\/chat\/completions\/?$/i.test(raw)) return raw.replace(/\/$/, "");
  return `${raw.replace(/\/$/, "")}/chat/completions`;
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
  costSar: number;
  status: "success" | "failed";
}) {
  try {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, provider_name, model_id, prompt_tokens,
         completion_tokens, total_tokens, latency_ms, cost_sar, status,
         user_id, agent_id, workflow_id, correlation_id, request_kind, created_at)
      VALUES
        (${input.tenantId}, ${input.providerId}, 'openai', ${input.model},
         ${input.promptTokens}, ${input.completionTokens}, ${input.totalTokens},
         ${input.latencyMs}, ${input.costSar}, ${input.status},
         ${input.userId ?? null}, ${input.agentId ?? null},
         ${input.workflowId ?? null}, ${input.correlationId},
         ${input.requestKind ?? "multimodal_completion"}, NOW())
    `);
    await db.execute(sql`
      UPDATE ai_providers
      SET total_requests = COALESCE(total_requests, 0) + 1,
          monthly_spent_sar = COALESCE(monthly_spent_sar, 0) + ${input.costSar},
          updated_at = NOW()
      WHERE id = ${input.providerId} AND tenant_id = ${input.tenantId}
    `);
  } catch {
    // A telemetry failure never discloses a secret or rewrites model output.
  }
}

/**
 * Governed multimodal leg of the HRB AI gateway.
 *
 * It intentionally does not use n8n because the current n8n AI router accepts
 * sanitized text tasks only. Images remain inside the same HRB policy/secret/
 * cost/audit boundary and use the tenant's encrypted OpenAI provider record.
 */
export async function hrbMediaCompletion(
  request: HrbMediaRequest,
): Promise<HrbMediaResponse> {
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    request.externalProcessingApproved !== true
  ) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }

  const tenantId = request.tenantId.trim();
  if (!tenantId) throw new Error(`AI_TENANT_REQUIRED:${correlationId}`);

  const db = await getDb();
  if (!db) throw new Error(`AI_DATABASE_UNAVAILABLE:${correlationId}`);
  const result = await db.execute(sql`
    SELECT id, api_key_encrypted, api_endpoint, model_name, cost_per_1k_tokens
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
        cost_per_1k_tokens?: number | string | null;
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

  const providerId = Number(row.id);
  const model = request.model || row.model_name?.trim() || "gpt-4o-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(endpoint(row.api_endpoint), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: request.messages,
        max_tokens: request.maxTokens ?? 2_000,
        temperature: request.temperature ?? 0.2,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      await recordAttempt({
        tenantId,
        providerId,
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
        costSar: 0,
        status: "failed",
      });
      throw new Error(`AI_MEDIA_HTTP_${response.status}:${correlationId}`);
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new Error(`AI_MEDIA_INVALID_RESPONSE:${correlationId}`);
    }
    const promptTokens = numberFrom(data.usage?.prompt_tokens);
    const completionTokens = numberFrom(data.usage?.completion_tokens);
    const totalTokens =
      numberFrom(data.usage?.total_tokens) || promptTokens + completionTokens;
    const costPer1k = numberFrom(row.cost_per_1k_tokens);
    const costSar = (totalTokens / 1000) * costPer1k;
    const latencyMs = Date.now() - startedAt;
    await recordAttempt({
      tenantId,
      providerId,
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
      costSar,
      status: "success",
    });
    return {
      content,
      provider: "openai",
      model: data.model || model,
      correlationId,
      latencyMs,
      usage: { promptTokens, completionTokens, totalTokens },
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error(`AI_MEDIA_TIMEOUT:${correlationId}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
