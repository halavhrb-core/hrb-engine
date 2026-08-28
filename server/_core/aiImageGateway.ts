import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { generateCorrelationId } from "./errorHandler";
import {
  calculateAiCost,
  type AiCostResult,
  type AiProviderPricing,
} from "./aiPricing";
import { decryptSecret } from "./secretCrypto";

export const HRB_IMAGE_PROVIDER_NAME = "hrb-image-generation";

export interface HrbImageRequest {
  tenantId: string;
  userId?: string;
  prompt: string;
  originalImages?: Array<{
    url?: string;
    b64Json?: string;
    mimeType?: string;
  }>;
  model?: string;
  quality?: string;
  externalProcessingApproved: true;
}

export interface HrbImageResponse {
  b64Json: string;
  mimeType: string;
  model: string;
  correlationId: string;
  latencyMs: number;
}

type ImageProvider = AiProviderPricing & {
  id: number;
  key: string;
  baseUrl: string;
  model?: string;
};

async function resolveImageProvider(
  tenantId: string,
  correlationId: string,
): Promise<ImageProvider> {
  const db = await getDb();
  if (!db) throw new Error(`AI_DATABASE_UNAVAILABLE:${correlationId}`);
  const result = await db.execute(sql`
    SELECT id, api_key_encrypted, api_endpoint, model_name, pricing_mode,
           cost_per_1k_tokens, cost_per_request_sar, cost_per_minute_sar,
           input_cost_per_1m_tokens_sar, output_cost_per_1m_tokens_sar
    FROM ai_providers
    WHERE tenant_id = ${tenantId}
      AND provider_type = 'custom'
      AND name = ${HRB_IMAGE_PROVIDER_NAME}
      AND is_active = true
      AND api_key_encrypted IS NOT NULL
      AND api_endpoint IS NOT NULL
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
  if (!row?.id || !row.api_key_encrypted || !row.api_endpoint) {
    throw new Error(`AI_IMAGE_PROVIDER_NOT_CONFIGURED:${correlationId}`);
  }
  let key: string;
  try {
    key = decryptSecret(row.api_key_encrypted).trim();
  } catch {
    throw new Error(`AI_IMAGE_PROVIDER_SECRET_INVALID:${correlationId}`);
  }
  if (!key) throw new Error(`AI_IMAGE_PROVIDER_SECRET_INVALID:${correlationId}`);
  return {
    id: Number(row.id),
    key,
    baseUrl: row.api_endpoint.replace(/\/$/, ""),
    model: row.model_name?.trim() || undefined,
    pricingMode: row.pricing_mode,
    costPer1kTokens: row.cost_per_1k_tokens,
    costPerRequestSar: row.cost_per_request_sar,
    costPerMinuteSar: row.cost_per_minute_sar,
    inputCostPer1mTokensSar: row.input_cost_per_1m_tokens_sar,
    outputCostPer1mTokensSar: row.output_cost_per_1m_tokens_sar,
  };
}

async function recordImageRequest(input: {
  tenantId: string;
  providerId: number;
  userId?: string;
  model: string;
  correlationId: string;
  latencyMs: number;
  status: "success" | "failed";
  cost: AiCostResult;
}) {
  try {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, provider_name, model_id, prompt_tokens,
         completion_tokens, total_tokens, latency_ms, cost_sar, status,
         user_id, agent_id, correlation_id, request_kind,
         billing_unit, billable_quantity, cost_source, created_at)
      VALUES
        (${input.tenantId}, ${input.providerId}, ${HRB_IMAGE_PROVIDER_NAME}, ${input.model},
         0, 0, 0, ${input.latencyMs}, ${input.cost.costSar}, ${input.status},
         ${input.userId ?? null}, 'image-generation', ${input.correlationId},
         'image_generation', ${input.cost.billingUnit}, ${input.cost.billableQuantity},
         ${input.cost.costSource}, NOW())
    `);
    await db.execute(sql`
      UPDATE ai_providers
      SET total_requests = COALESCE(total_requests, 0) + 1,
          monthly_spent_sar = COALESCE(monthly_spent_sar, 0) + ${input.cost.costSar},
          updated_at = NOW()
      WHERE id = ${input.providerId} AND tenant_id = ${input.tenantId}
    `);
  } catch {
    // Do not disclose provider details when telemetry is unavailable.
  }
}

export async function hrbGenerateImage(
  request: HrbImageRequest,
): Promise<HrbImageResponse> {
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
  const provider = await resolveImageProvider(tenantId, correlationId);
  const model = request.model || provider.model || "MODEL_GPT_IMAGE_2";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(
      `${provider.baseUrl}/images.v1.ImageService/GenerateImage`,
      {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "connect-protocol-version": "1",
          authorization: `Bearer ${provider.key}`,
        },
        body: JSON.stringify({
          prompt: request.prompt,
          original_images: request.originalImages || [],
          model,
          ...(request.quality ? { quality: request.quality } : {}),
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      await recordImageRequest({
        tenantId,
        providerId: provider.id,
        userId: request.userId,
        model,
        correlationId,
        latencyMs: Date.now() - startedAt,
        status: "failed",
        cost: calculateAiCost(provider, { requestCount: 0 }),
      });
      throw new Error(`AI_IMAGE_HTTP_${response.status}:${correlationId}`);
    }
    const payload = (await response.json()) as {
      image?: { b64Json?: unknown; mimeType?: unknown };
      cost_sar?: unknown;
    };
    const b64Json =
      typeof payload.image?.b64Json === "string" ? payload.image.b64Json : "";
    const mimeType =
      typeof payload.image?.mimeType === "string"
        ? payload.image.mimeType
        : "image/png";
    if (!b64Json) throw new Error(`AI_IMAGE_INVALID_RESPONSE:${correlationId}`);
    const latencyMs = Date.now() - startedAt;
    const reportedCost = Number(payload.cost_sar);
    const cost = calculateAiCost(provider, {
      requestCount: 1,
      reportedCostSar:
        Number.isFinite(reportedCost) && reportedCost >= 0
          ? reportedCost
          : undefined,
    });
    await recordImageRequest({
      tenantId,
      providerId: provider.id,
      userId: request.userId,
      model,
      correlationId,
      latencyMs,
      status: "success",
      cost,
    });
    return { b64Json, mimeType, model, correlationId, latencyMs };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error(`AI_IMAGE_TIMEOUT:${correlationId}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function hrbListImageModels(request: {
  tenantId: string;
  userId?: string;
  externalProcessingApproved: true;
}): Promise<{ models: Array<{ model?: string; id?: string }> }> {
  const correlationId = generateCorrelationId();
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    request.externalProcessingApproved !== true
  ) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }
  const provider = await resolveImageProvider(
    request.tenantId.trim(),
    correlationId,
  );
  const response = await fetch(
    `${provider.baseUrl}/images.v1.ImageService/ListModels`,
    {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "connect-protocol-version": "1",
        authorization: `Bearer ${provider.key}`,
      },
      body: "{}",
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(`AI_IMAGE_MODELS_HTTP_${response.status}:${correlationId}`);
  }
  const payload = (await response.json()) as {
    models?: Array<{ model?: string; id?: string }>;
  };
  return { models: Array.isArray(payload.models) ? payload.models : [] };
}
