import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { generateCorrelationId } from "./errorHandler";
import {
  calculateAiCost,
  type AiCostResult,
  type AiProviderPricing,
} from "./aiPricing";
import { decryptSecret } from "./secretCrypto";

export interface HrbAudioTranscriptionRequest {
  tenantId: string;
  userId?: string;
  correlationId?: string;
  audio: Buffer;
  mimeType: string;
  fileName: string;
  model?: string;
  prompt?: string;
  language?: string;
  requestKind?: string;
  externalProcessingApproved: true;
}

export interface HrbAudioTranscriptionResponse {
  text: string;
  language: string;
  duration: number;
  segments: unknown[];
  model: string;
  provider: "openai";
  correlationId: string;
  latencyMs: number;
}

type AudioProvider = AiProviderPricing & {
  id: number;
  key: string;
  endpoint?: string | null;
};

function numberFrom(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function audioEndpoint(configured: string | null | undefined) {
  const raw = configured?.trim();
  if (!raw) return "https://api.openai.com/v1/audio/transcriptions";
  const base = raw
    .replace(/\/$/, "")
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/audio\/transcriptions$/i, "");
  return `${base}/audio/transcriptions`;
}

async function resolveAudioProvider(
  tenantId: string,
  correlationId: string,
): Promise<AudioProvider> {
  const db = await getDb();
  if (!db) throw new Error(`AI_DATABASE_UNAVAILABLE:${correlationId}`);
  const providerResult = await db.execute(sql`
    SELECT id, api_key_encrypted, api_endpoint, pricing_mode,
           cost_per_1k_tokens, cost_per_request_sar, cost_per_minute_sar,
           input_cost_per_1m_tokens_sar, output_cost_per_1m_tokens_sar
    FROM ai_providers
    WHERE tenant_id = ${tenantId}
      AND provider_type = 'openai'
      AND is_active = true
      AND api_key_encrypted IS NOT NULL
    ORDER BY is_default DESC, id ASC
    LIMIT 1
  `);
  const row = providerResult.rows[0] as
    | {
        id?: number | string;
        api_key_encrypted?: string | null;
        api_endpoint?: string | null;
        pricing_mode?: string | null;
        cost_per_1k_tokens?: number | string | null;
        cost_per_request_sar?: number | string | null;
        cost_per_minute_sar?: number | string | null;
        input_cost_per_1m_tokens_sar?: number | string | null;
        output_cost_per_1m_tokens_sar?: number | string | null;
      }
    | undefined;
  if (!row?.id || !row.api_key_encrypted) {
    throw new Error(`AI_AUDIO_PROVIDER_NOT_CONFIGURED:${correlationId}`);
  }
  let key: string;
  try {
    key = decryptSecret(row.api_key_encrypted).trim();
  } catch {
    throw new Error(`AI_AUDIO_PROVIDER_SECRET_INVALID:${correlationId}`);
  }
  if (!key) throw new Error(`AI_AUDIO_PROVIDER_SECRET_INVALID:${correlationId}`);
  return {
    id: Number(row.id),
    key,
    endpoint: row.api_endpoint,
    pricingMode: row.pricing_mode,
    costPer1kTokens: row.cost_per_1k_tokens,
    costPerRequestSar: row.cost_per_request_sar,
    costPerMinuteSar: row.cost_per_minute_sar,
    inputCostPer1mTokensSar: row.input_cost_per_1m_tokens_sar,
    outputCostPer1mTokensSar: row.output_cost_per_1m_tokens_sar,
  };
}

export async function hrbTranscribeAudio(
  request: HrbAudioTranscriptionRequest,
): Promise<HrbAudioTranscriptionResponse> {
  const correlationId = request.correlationId || generateCorrelationId();
  const startedAt = Date.now();
  if (
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true" ||
    request.externalProcessingApproved !== true
  ) {
    throw new Error(`AI_EXTERNAL_PROCESSING_BLOCKED:${correlationId}`);
  }
  const tenantId = request.tenantId.trim();
  if (!tenantId) throw new Error(`AI_TENANT_REQUIRED:${correlationId}`);
  const provider = await resolveAudioProvider(tenantId, correlationId);

  const model =
    request.model?.trim() ||
    process.env.HRB_OPENAI_TRANSCRIPTION_MODEL?.trim() ||
    "whisper-1";
  const arrayBuffer = new ArrayBuffer(request.audio.byteLength);
  new Uint8Array(arrayBuffer).set(request.audio);
  const form = new FormData();
  form.append("model", model);
  form.append(
    "file",
    new Blob([arrayBuffer], { type: request.mimeType }),
    request.fileName,
  );
  form.append("response_format", "verbose_json");
  if (request.prompt?.trim()) form.append("prompt", request.prompt.trim());
  if (request.language?.trim()) form.append("language", request.language.trim());

  try {
    const response = await fetch(audioEndpoint(provider.endpoint), {
      method: "POST",
      headers: { Authorization: `Bearer ${provider.key}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      await recordAudioUsage({
        tenantId,
        providerId: provider.id,
        userId: request.userId,
        correlationId,
        model,
        latencyMs: Date.now() - startedAt,
        status: "failed",
        requestKind: request.requestKind,
        cost: calculateAiCost(provider, { requestCount: 0 }),
      });
      throw new Error(`AI_AUDIO_HTTP_${response.status}:${correlationId}`);
    }
    const payload = (await response.json()) as {
      text?: unknown;
      language?: unknown;
      duration?: unknown;
      segments?: unknown;
      cost_sar?: unknown;
      usage?: {
        prompt_tokens?: unknown;
        completion_tokens?: unknown;
        total_tokens?: unknown;
        input_tokens?: unknown;
        output_tokens?: unknown;
      };
    };
    const text = typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) throw new Error(`AI_AUDIO_EMPTY:${correlationId}`);
    const language =
      typeof payload.language === "string" ? payload.language.slice(0, 10) : "ar";
    const duration = numberFrom(payload.duration);
    const segments = Array.isArray(payload.segments) ? payload.segments : [];
    const promptTokens =
      numberFrom(payload.usage?.prompt_tokens) ||
      numberFrom(payload.usage?.input_tokens);
    const completionTokens =
      numberFrom(payload.usage?.completion_tokens) ||
      numberFrom(payload.usage?.output_tokens);
    const totalTokens =
      numberFrom(payload.usage?.total_tokens) || promptTokens + completionTokens;
    const cost = calculateAiCost(provider, {
      promptTokens,
      completionTokens,
      totalTokens,
      durationSeconds: duration,
      requestCount: 1,
      reportedCostSar: numberFrom(payload.cost_sar),
    });
    const latencyMs = Date.now() - startedAt;
    await recordAudioUsage({
      tenantId,
      providerId: provider.id,
      userId: request.userId,
      correlationId,
      model,
      latencyMs,
      status: "success",
      requestKind: request.requestKind,
      promptTokens,
      completionTokens,
      totalTokens,
      cost,
    });
    return {
      text,
      language,
      duration,
      segments,
      model,
      provider: "openai",
      correlationId,
      latencyMs,
    };
  } catch (error) {
    throw error;
  }
}

async function recordAudioUsage(input: {
  tenantId: string;
  providerId: number;
  userId?: string;
  correlationId: string;
  model: string;
  latencyMs: number;
  status: "success" | "failed";
  requestKind?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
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
        (${input.tenantId}, ${input.providerId}, 'openai', ${input.model},
         ${input.promptTokens ?? 0}, ${input.completionTokens ?? 0},
         ${input.totalTokens ?? 0}, ${input.latencyMs}, ${input.cost.costSar},
         ${input.status}, ${input.userId ?? null}, 'voice-transcription',
         ${input.correlationId}, ${input.requestKind ?? "voice_transcription"},
         ${input.cost.billingUnit}, ${input.cost.billableQuantity},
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
    // Usage telemetry must never disclose provider credentials.
  }
}
