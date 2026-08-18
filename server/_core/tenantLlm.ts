import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { assertTenantExternalAiEnabled, assertUserConsent } from "./legalDataAdmission";
import { decryptSecret } from "./secretCrypto";
import type { InvokeResult, Message, ResponseFormat } from "./llm";

type ProviderRow = {
  id: number;
  provider_type: string;
  api_endpoint: string | null;
  model_name: string | null;
  model_id: string | null;
  api_key_encrypted: string | null;
  max_tokens: number | string;
  temperature: number | string;
  cost_per_1k_tokens: number | string;
  monthly_budget_sar: number | string;
  monthly_spent_sar: number | string;
};

export type TenantInvokeParams = {
  tenantId: string;
  userId: number;
  messages: Message[];
  model?: string;
  maxTokens?: number;
  responseFormat?: ResponseFormat;
};

function openAiCompatibleEndpoint(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "عنوان مزود الذكاء الاصطناعي غير صالح" });
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname.includes("manus") || hostname.includes("forge")) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "يمنع استخدام Manus أو Forge لمعالجة بيانات HRB الحقيقية",
    });
  }

  const localDev = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && localDev)) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "يجب أن يستخدم مزود الذكاء الاصطناعي اتصال HTTPS",
    });
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(path)) return url.toString();
  if (/\/v1$/i.test(path)) url.pathname = `${path}/chat/completions`;
  else url.pathname = `${path || ""}/v1/chat/completions`;
  return url.toString();
}

function normalizeTextMessages(messages: Message[]) {
  return messages.map(message => {
    const parts = Array.isArray(message.content) ? message.content : [message.content];
    const text: string[] = [];
    for (const part of parts) {
      if (typeof part === "string") {
        text.push(part);
        continue;
      }
      if (part.type === "text") {
        text.push(part.text);
        continue;
      }
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "إرسال الصور والملفات إلى مزود AI خارجي مغلق حتى اكتمال بوابة فحص المحتوى",
      });
    }
    return {
      role: message.role,
      ...(message.name ? { name: message.name } : {}),
      ...(message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}),
      content: text.join("\n"),
    };
  });
}

async function loadProvider(tenantId: string): Promise<ProviderRow> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const result = await db.execute(sql`
    SELECT id, provider_type, api_endpoint, model_name, model_id, api_key_encrypted,
           max_tokens, temperature, cost_per_1k_tokens, monthly_budget_sar, monthly_spent_sar
    FROM ai_providers
    WHERE tenant_id = ${tenantId}
      AND is_active = true
      AND api_endpoint IS NOT NULL
      AND api_key_encrypted IS NOT NULL
      AND provider_type IN ('openai', 'deepseek', 'custom')
    ORDER BY is_default DESC, id ASC
    LIMIT 1
  `);
  const provider = result.rows[0] as ProviderRow | undefined;
  if (!provider) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "لا يوجد مزود AI خارجي نشط ومهيأ لهذه المؤسسة",
    });
  }
  return provider;
}

async function updateProviderOutcome(
  tenantId: string,
  providerId: number,
  status: "ACTIVE" | "DEGRADED" | "RATE_LIMITED" | "AUTH_FAILED",
  message: string,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    UPDATE ai_providers
    SET connection_status = ${status}, last_test_status = ${status === "ACTIVE" ? "success" : "failed"},
        last_test_message = ${message}, last_tested_at = NOW(), updated_at = NOW()
    WHERE id = ${providerId} AND tenant_id = ${tenantId}
  `).catch(() => undefined);
}

export async function invokeTenantLLM(params: TenantInvokeParams): Promise<InvokeResult> {
  await assertTenantExternalAiEnabled(params.tenantId);
  await assertUserConsent(params.tenantId, params.userId, "ai_external_processing");

  const provider = await loadProvider(params.tenantId);
  const budget = Number(provider.monthly_budget_sar ?? 0);
  const spent = Number(provider.monthly_spent_sar ?? 0);
  if (budget > 0 && spent >= budget) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "تم بلوغ الميزانية الشهرية لمزود الذكاء الاصطناعي" });
  }

  const endpoint = openAiCompatibleEndpoint(String(provider.api_endpoint));
  let apiKey: string;
  try {
    apiKey = decryptSecret(String(provider.api_key_encrypted));
  } catch {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "تعذر فتح مفتاح مزود الذكاء الاصطناعي المشفر على الخادم",
    });
  }

  const model = provider.model_name?.trim() || provider.model_id?.trim() || params.model?.trim();
  if (!model) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لم يتم تحديد نموذج للمزود النشط" });
  }

  const providerLimit = Math.max(256, Number(provider.max_tokens || 4096));
  const requestedLimit = params.maxTokens ?? providerLimit;
  const maxTokens = Math.min(requestedLimit, providerLimit);
  const temperature = Number(provider.temperature ?? 0.7);
  const payload: Record<string, unknown> = {
    model,
    messages: normalizeTextMessages(params.messages),
    max_tokens: maxTokens,
    temperature: Number.isFinite(temperature) ? temperature : 0.7,
  };
  if (params.responseFormat) payload.response_format = params.responseFormat;

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    await updateProviderOutcome(params.tenantId, provider.id, "DEGRADED", "تعذر الوصول إلى المزود الخارجي");
    throw new TRPCError({ code: "BAD_GATEWAY", message: "تعذر الوصول إلى مزود الذكاء الاصطناعي" });
  }

  if (!response.ok) {
    const status = response.status === 429 ? "RATE_LIMITED"
      : response.status === 401 || response.status === 403 ? "AUTH_FAILED"
        : "DEGRADED";
    await response.body?.cancel().catch(() => undefined);
    await updateProviderOutcome(params.tenantId, provider.id, status, `HTTP_${response.status}`);
    throw new TRPCError({ code: "BAD_GATEWAY", message: `فشل مزود الذكاء الاصطناعي [HTTP ${response.status}]` });
  }

  const result = await response.json() as InvokeResult;
  const usage = result.usage;
  const totalTokens = Number(usage?.total_tokens ?? 0);
  const costRate = Number(provider.cost_per_1k_tokens ?? 0);
  const costSar = Number.isFinite(costRate) && totalTokens > 0 ? (totalTokens / 1000) * costRate : 0;
  const latency = Date.now() - started;

  const db = await getDb();
  if (db) {
    await db.execute(sql`
      INSERT INTO ai_usage_log
        (tenant_id, provider_id, model_id, prompt_tokens, completion_tokens, total_tokens,
         latency_ms, cost_sar, status, created_at)
      VALUES
        (${params.tenantId}, ${provider.id}, ${model}, ${Number(usage?.prompt_tokens ?? 0)},
         ${Number(usage?.completion_tokens ?? 0)}, ${totalTokens}, ${latency}, ${costSar}, 'success', NOW())
    `).catch(() => undefined);
    await db.execute(sql`
      UPDATE ai_providers
      SET total_requests = total_requests + 1,
          monthly_spent_sar = monthly_spent_sar + ${costSar},
          connection_status = 'ACTIVE', last_test_status = 'success',
          last_test_message = 'اتصال فعلي ناجح', last_tested_at = NOW(), updated_at = NOW()
      WHERE id = ${provider.id} AND tenant_id = ${params.tenantId}
    `).catch(() => undefined);
  }

  return result;
}
