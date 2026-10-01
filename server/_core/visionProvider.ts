import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { decryptSecret } from "./secretCrypto";
import { generateCorrelationId } from "./errorHandler";
import { calculateAiCost } from "./aiPricing";

export interface HrbVisionImage {
  label: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

interface ProviderRow {
  id: number;
  api_key_encrypted: string | null;
  api_endpoint: string | null;
  model_name: string | null;
  pricing_mode: string | null;
  cost_per_1k_tokens: string | number | null;
  cost_per_request_sar: string | number | null;
  cost_per_minute_sar: string | number | null;
  input_cost_per_1m_tokens_sar: string | number | null;
  output_cost_per_1m_tokens_sar: string | number | null;
}

function responsesEndpoint(configured?: string | null): string {
  const raw = configured?.trim();

  if (!raw) return "https://api.openai.com/v1/responses";

  if (/\/responses\/?$/i.test(raw))
    return raw.replace(/\/$/, "");

  if (/\/chat\/completions\/?$/i.test(raw))
    return raw.replace(/\/chat\/completions\/?$/i, "/responses");

  if (/\/v1\/?$/i.test(raw))
    return `${raw.replace(/\/$/, "")}/responses`;

  return `${raw.replace(/\/$/, "")}/responses`;
}

function extractOutputText(data: Record<string, any>): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  const output = Array.isArray(data.output) ? data.output : [];

  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];

    for (const part of content) {
      if (
        part?.type === "output_text" &&
        typeof part?.text === "string" &&
        part.text.trim()
      ) {
        return part.text.trim();
      }
    }
  }

  throw new Error("VISION_RESPONSE_EMPTY");
}

async function resolveProvider(tenantId: string): Promise<{
  providerId: number | null;
  key: string;
  endpoint: string;
  model: string;
  pricing: ProviderRow | null;
}> {
  const db = await getDb();

  if (db) {
    const result = await db.execute(sql`
      SELECT
        id,
        api_key_encrypted,
        api_endpoint,
        model_name,
        pricing_mode,
        cost_per_1k_tokens,
        cost_per_request_sar,
        cost_per_minute_sar,
        input_cost_per_1m_tokens_sar,
        output_cost_per_1m_tokens_sar
      FROM ai_providers
      WHERE tenant_id = ${tenantId}
        AND provider_type = 'openai'
        AND is_active = true
        AND api_key_encrypted IS NOT NULL
      ORDER BY is_default DESC, id ASC
      LIMIT 1
    `);

    const row = result.rows[0] as unknown as ProviderRow | undefined;

    if (row?.api_key_encrypted) {
      const key = decryptSecret(row.api_key_encrypted).trim();

      if (key) {
        return {
          providerId: Number(row.id),
          key,
          endpoint: responsesEndpoint(row.api_endpoint),
          model:
            process.env.HRB_OPENAI_VISION_MODEL?.trim() ||
            row.model_name?.trim() ||
            "gpt-6-astra",
          pricing: row,
        };
      }
    }
  }

  if (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true") {
    const key = process.env.OPENAI_API_KEY?.trim();

    if (key) {
      return {
        providerId: null,
        key,
        endpoint: "https://api.openai.com/v1/responses",
        model:
          process.env.HRB_OPENAI_VISION_MODEL?.trim() ||
          "gpt-6-astra",
        pricing: null,
      };
    }
  }

  throw new Error("HRB_VISION_PROVIDER_NOT_CONFIGURED");
}

async function recordVisionUsage(input: {
  tenantId: string;
  userId: string;
  providerId: number | null;
  model: string;
  correlationId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  pricing: ProviderRow | null;
}) {
  try {
    const db = await getDb();
    if (!db) return;

    const cost = calculateAiCost(
      {
        pricingMode: input.pricing?.pricing_mode,
        costPer1kTokens: input.pricing?.cost_per_1k_tokens,
        costPerRequestSar: input.pricing?.cost_per_request_sar,
        costPerMinuteSar: input.pricing?.cost_per_minute_sar,
        inputCostPer1mTokensSar:
          input.pricing?.input_cost_per_1m_tokens_sar,
        outputCostPer1mTokensSar:
          input.pricing?.output_cost_per_1m_tokens_sar,
      },
      {
        promptTokens: input.inputTokens,
        completionTokens: input.outputTokens,
        totalTokens: input.totalTokens,
        requestCount: 1,
      },
    );

    await db.execute(sql`
      INSERT INTO ai_usage_log (
        tenant_id,
        provider_id,
        provider_name,
        model_id,
        prompt_tokens,
        completion_tokens,
        total_tokens,
        latency_ms,
        cost_sar,
        status,
        user_id,
        agent_id,
        correlation_id,
        request_kind,
        billing_unit,
        billable_quantity,
        cost_source,
        created_at
      )
      VALUES (
        ${input.tenantId},
        ${input.providerId},
        'openai-vision',
        ${input.model},
        ${input.inputTokens},
        ${input.outputTokens},
        ${input.totalTokens},
        ${input.latencyMs},
        ${cost.costSar},
        'success',
        ${input.userId},
        'hrb-smart-capture',
        ${input.correlationId},
        'smart_capture_vision',
        ${cost.billingUnit},
        ${cost.billableQuantity},
        ${cost.costSource},
        NOW()
      )
    `);
  } catch {
    console.warn("[HRB Smart Capture] AI usage logging failed");
  }
}

export async function hrbVisionAnalysis(input: {
  tenantId: string;
  userId: string;
  prompt: string;
  images: HrbVisionImage[];
  externalProcessingApproved: true;
}) {
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    input.externalProcessingApproved !== true
  ) {
    throw new Error("AI_EXTERNAL_PROCESSING_BLOCKED");
  }

  if (!input.images.length) {
    throw new Error("SMART_CAPTURE_NO_IMAGES");
  }

  if (input.images.length > 12) {
    throw new Error("SMART_CAPTURE_TOO_MANY_IMAGES");
  }

  const provider = await resolveProvider(input.tenantId);
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();

  const content: Array<Record<string, unknown>> = [
    {
      type: "input_text",
      text: input.prompt,
    },
  ];

  for (const image of input.images) {
    content.push({
      type: "input_text",
      text: `الصورة التالية ضمن جلسة HRB Smart Capture: ${image.label}`,
    });

    content.push({
      type: "input_image",
      image_url:
        `data:${image.mimeType};base64,${image.base64}`,
      detail: "auto",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);

  try {
    const response = await fetch(provider.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model: provider.model,
        store: false,
        input: [
          {
            role: "user",
            content,
          },
        ],
        max_output_tokens: 3000,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(
        `[HRB Smart Capture] vision provider HTTP ${response.status} cid=${correlationId}`,
      );
      throw new Error(
        `VISION_PROVIDER_HTTP_${response.status}:${correlationId}`,
      );
    }

    const data = (await response.json()) as Record<string, any>;
    const text = extractOutputText(data);

    const usage =
      data.usage && typeof data.usage === "object"
        ? data.usage
        : {};

    const inputTokens = Number(usage.input_tokens ?? 0);
    const outputTokens = Number(usage.output_tokens ?? 0);
    const totalTokens =
      Number(usage.total_tokens ?? 0) ||
      inputTokens + outputTokens;

    const latencyMs = Date.now() - startedAt;

    await recordVisionUsage({
      tenantId: input.tenantId,
      userId: input.userId,
      providerId: provider.providerId,
      model: provider.model,
      correlationId,
      inputTokens,
      outputTokens,
      totalTokens,
      latencyMs,
      pricing: provider.pricing,
    });

    return {
      text,
      model: provider.model,
      correlationId,
      latencyMs,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens,
      },
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error(`VISION_TIMEOUT:${correlationId}`);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
