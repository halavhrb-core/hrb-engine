import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { decryptSecret } from "./secretCrypto";
import { generateCorrelationId } from "./errorHandler";
import { calculateAiCost } from "./aiPricing";
import { geminiVisionRequest, readGeminiVisionResponse } from "./visionGemini";

export interface HrbVisionImage {
  label: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

interface ProviderRow {
  id: number;
  provider_type: "openai" | "gemini";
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

interface ResolvedVisionProvider {
  kind: "openai" | "gemini";
  providerId: number | null;
  key: string;
  endpoint: string;
  model: string;
  pricing: ProviderRow | null;
}

async function resolveProviders(tenantId: string): Promise<ResolvedVisionProvider[]> {
  const providers: ResolvedVisionProvider[] = [];
  const seenKeys = new Set<string>();
  const db = await getDb();

  if (db) {
    const result = await db.execute(sql`
      SELECT
        id,
        provider_type,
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
        AND provider_type IN ('openai', 'gemini')
        AND is_active = true
        AND api_key_encrypted IS NOT NULL
      ORDER BY is_default DESC, id ASC
      LIMIT 8
    `);

    for (const raw of result.rows) {
      const row = raw as unknown as ProviderRow;
      if (!row?.api_key_encrypted || !["openai", "gemini"].includes(row.provider_type)) continue;
      try {
        const key = decryptSecret(row.api_key_encrypted).trim();
        const credentialIdentity = `${row.provider_type}:${key}`;
        if (!key || seenKeys.has(credentialIdentity)) continue;
        seenKeys.add(credentialIdentity);
        providers.push({
          kind: row.provider_type,
          providerId: Number(row.id),
          key,
          endpoint: row.provider_type === "openai" ? responsesEndpoint(row.api_endpoint) : "",
          model: row.provider_type === "gemini"
            ? row.model_name?.trim() || "gemini-3.1-flash-lite"
            : process.env.HRB_OPENAI_VISION_MODEL?.trim() || row.model_name?.trim() || "gpt-4o",
          pricing: row,
        });
      } catch {
        // Skip an unreadable credential; another tenant credential may be healthy.
      }
    }
  }

  if (process.env.HRB_AI_LEGACY_ENV_FALLBACK === "true") {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (key && !seenKeys.has(`openai:${key}`)) {
      providers.push({
        kind: "openai",
        providerId: null,
        key,
        endpoint: "https://api.openai.com/v1/responses",
        model: process.env.HRB_OPENAI_VISION_MODEL?.trim() || "gpt-4o",
        pricing: null,
      });
    }
  }

  if (providers.length === 0) {
    throw new Error("HRB_VISION_PROVIDER_NOT_CONFIGURED");
  }
  return providers;
}

async function recordVisionUsage(input: {
  tenantId: string;
  userId: string;
  providerId: number | null;
  kind: "openai" | "gemini";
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
        ${input.kind + '-vision'},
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

  if (input.images.length > 18) {
    throw new Error("SMART_CAPTURE_TOO_MANY_IMAGES");
  }

  const providers = await resolveProviders(input.tenantId);
  const correlationId = generateCorrelationId();
  const startedAt = Date.now();

  const content: Array<Record<string, unknown>> = [
    { type: "input_text", text: input.prompt },
  ];
  for (const image of input.images) {
    content.push({
      type: "input_text",
      text: `الصورة التالية ضمن جلسة HRB Smart Capture: ${image.label}`,
    });
    content.push({
      type: "input_image",
      image_url: `data:${image.mimeType};base64,${image.base64}`,
      detail: "auto",
    });
  }

  let lastStatus = 0;
  let lastError = "VISION_PROVIDER_UNAVAILABLE";

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);
      try {
        const request = provider.kind === "gemini"
          ? geminiVisionRequest(provider.model, provider.key, input.prompt, input.images)
          : { endpoint: provider.endpoint, headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` }, body: JSON.stringify({ model: provider.model, store: false, input: [{ role: "user", content }], max_output_tokens: 3000 }) };
        const response = await fetch(request.endpoint, {
          method: "POST", headers: request.headers, body: request.body,
          redirect: "error", signal: controller.signal,
        });

        if (!response.ok) {
          lastStatus = response.status;
          lastError = `VISION_PROVIDER_HTTP_${response.status}`;
          console.error(
            `[HRB Smart Capture] vision provider HTTP ${response.status} attempt=${attempt} cid=${correlationId}`,
          );
          if (response.status === 401 || response.status === 403) break;
          if ([429, 500, 502, 503, 504].includes(response.status)) {
            if (attempt < 3) {
              const retryHeader = Number(response.headers.get("retry-after") ?? 0);
              const waitMs = retryHeader > 0
                ? Math.min(5_000, retryHeader * 1000)
                : attempt * 1_500;
              await new Promise((resolve) => setTimeout(resolve, waitMs));
              continue;
            }
            break;
          }
          break;
        }

        const data = (await response.json()) as Record<string, any>;
        const usage = data.usage && typeof data.usage === "object" ? data.usage : {};
        const result = provider.kind === "gemini" ? readGeminiVisionResponse(data) : {
          text: extractOutputText(data), inputTokens: Number(usage.input_tokens ?? 0), outputTokens: Number(usage.output_tokens ?? 0),
          totalTokens: Number(usage.total_tokens ?? 0) || Number(usage.input_tokens ?? 0) + Number(usage.output_tokens ?? 0),
        };
        const { text, inputTokens, outputTokens, totalTokens } = result;
        const latencyMs = Date.now() - startedAt;

        await recordVisionUsage({
          tenantId: input.tenantId,
          userId: input.userId,
          providerId: provider.providerId,
          kind: provider.kind,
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
          usage: { inputTokens, outputTokens, totalTokens },
        };
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          lastError = "VISION_TIMEOUT";
        } else {
          lastError = String((error as Error)?.message ?? "VISION_PROVIDER_UNAVAILABLE");
        }
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 1_500));
          continue;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  if (lastStatus === 429) {
    throw new Error(`VISION_PROVIDER_RATE_LIMITED:${correlationId}`);
  }
  throw new Error(`${lastError}:${correlationId}`);
}