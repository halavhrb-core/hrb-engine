export type AiProviderProbeStatus =
  | "ACTIVE"
  | "DEGRADED"
  | "RATE_LIMITED"
  | "AUTH_FAILED"
  | "NOT_CONFIGURED";

export interface AiProviderProbeResult {
  success: boolean;
  status: AiProviderProbeStatus;
  message: string;
}

const PROVIDER_HOSTS: Record<string, string> = {
  openai: "api.openai.com",
  deepseek: "api.deepseek.com",
};

const DEFAULT_BASE_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com/v1",
};

export function providerModelsEndpoint(
  providerType: string,
  configuredEndpoint?: string | null,
): string | null {
  const expectedHost = PROVIDER_HOSTS[providerType];
  const defaultBase = DEFAULT_BASE_URLS[providerType];
  if (!expectedHost || !defaultBase) return null;

  let url: URL;
  try {
    url = new URL(configuredEndpoint?.trim() || defaultBase);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== expectedHost) {
    return null;
  }

  let path = url.pathname.replace(/\/+$/, "");
  path = path.replace(/\/chat\/completions$/i, "");
  path = path.replace(/\/models$/i, "");
  if (!path) path = "/v1";
  url.pathname = `${path}/models`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

/**
 * Performs a credential-only probe. It sends no tenant or business content and
 * never returns the upstream response body, so keys and provider diagnostics
 * cannot leak through the admin UI or audit log.
 */
export async function probeAiProviderConnection(input: {
  providerType: string;
  configuredEndpoint?: string | null;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<AiProviderProbeResult> {
  const endpoint = providerModelsEndpoint(
    input.providerType,
    input.configuredEndpoint,
  );
  if (!endpoint) {
    return {
      success: false,
      status: "NOT_CONFIGURED",
      message:
        "عنوان المزود غير مدعوم للفحص الآمن؛ استخدم العنوان الرسمي للمزود",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 15_000);
  try {
    const response = await (input.fetchImpl ?? fetch)(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        success: true,
        status: "ACTIVE",
        message: "نجح الاتصال الحقيقي بالمزود وتم التحقق من المفتاح",
      };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        status: "AUTH_FAILED",
        message: "رفض المزود المفتاح؛ تحقق من المفتاح والمشروع والصلاحيات",
      };
    }
    if (response.status === 429) {
      return {
        success: false,
        status: "RATE_LIMITED",
        message: "المزود متاح لكن الحد أو الرصيد لا يسمح بالطلب الآن",
      };
    }
    return {
      success: false,
      status: "DEGRADED",
      message: `تعذر إكمال فحص المزود (HTTP ${response.status})`,
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      return {
        success: false,
        status: "DEGRADED",
        message: "انتهت مهلة الاتصال بالمزود",
      };
    }
    return {
      success: false,
      status: "DEGRADED",
      message: "تعذر الوصول إلى المزود من الخادم",
    };
  } finally {
    clearTimeout(timeout);
  }
}
