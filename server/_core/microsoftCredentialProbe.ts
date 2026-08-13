/**
 * Microsoft credential probe.
 *
 * The platform previously discovered a bad client secret only when a real user
 * reached the token-exchange step of an interactive sign-in. The failure surfaced
 * as a generic `MICROSOFT_TOKEN_HTTP=401`, which conflates several unrelated
 * causes and cannot be investigated without asking a person to attempt a login.
 *
 * This module verifies the credential pair directly, without any user, by
 * performing a client-credentials token request against the tenant. Microsoft
 * evaluates the client id and client secret for that grant, so the response
 * separates the causes precisely:
 *
 *   AADSTS7000215  wrong secret VALUE            -> INVALID_CLIENT_SECRET
 *   AADSTS7000222  secret EXPIRED                -> EXPIRED_CLIENT_SECRET
 *   AADSTS700016   application not found in tenant -> APPLICATION_NOT_FOUND
 *   AADSTS900023   tenant identifier not resolvable -> TENANT_NOT_FOUND
 *   AADSTS7000218  request body missing credential  -> MISSING_CLIENT_SECRET
 *
 * A successful client-credentials response proves the id/secret pair is valid.
 * It does NOT prove interactive sign-in works, because that additionally
 * requires a registered redirect URI and user consent; those are validated
 * separately by the provider policy and the callback flow. The probe therefore
 * reports credential validity only, and says so explicitly.
 *
 * Security: the secret is sent only to login.microsoftonline.com over TLS, is
 * never logged, and never appears in any returned value. Callers receive stable
 * non-sensitive codes.
 */

export type CredentialProbeCode =
  | "CREDENTIAL_VALID"
  | "INVALID_CLIENT_SECRET"
  | "EXPIRED_CLIENT_SECRET"
  | "MISSING_CLIENT_SECRET"
  | "APPLICATION_NOT_FOUND"
  | "TENANT_NOT_FOUND"
  | "INSUFFICIENT_GRANT"
  | "UNEXPECTED_REJECTION"
  | "NETWORK_UNREACHABLE";

export type CredentialProbeResult = {
  /** True only when Microsoft accepted the client id and secret pair. */
  credentialValid: boolean;
  code: CredentialProbeCode;
  /** Microsoft's own error identifier, e.g. "invalid_client". Non-sensitive. */
  providerError: string | null;
  /** First AADSTS code found in the response, e.g. "AADSTS7000215". */
  aadstsCode: string | null;
  httpStatus: number | null;
  /** Operator-facing explanation in Arabic. Contains no credential material. */
  message: string;
  /** The concrete next action an operator must take. */
  remediation: string;
};

/**
 * AADSTS identifiers vary in length (five to seven digits, e.g. AADSTS50011,
 * AADSTS700016, AADSTS7000215). The digit run must be anchored on both sides so
 * a longer code is never truncated into a different, valid-looking code —
 * truncating AADSTS7000215 to AADSTS700021 would misreport the cause entirely.
 */
const AADSTS_PATTERN = /AADSTS\d+/;

const AADSTS_MAP: Record<string, { code: CredentialProbeCode; message: string; remediation: string }> = {
  AADSTS7000215: {
    code: "INVALID_CLIENT_SECRET",
    message: "رفضت Microsoft سر التطبيق: القيمة المُرسلة لا تطابق أي سر مسجّل للتطبيق.",
    remediation:
      "أنشئ سراً جديداً في Microsoft Entra ضمن Certificates & secrets، وانسخ قيمة Value وقت الإنشاء (لا Secret ID)، ثم ضعها في متغير البيئة MICROSOFT_CLIENT_SECRET وأعد تشغيل الخدمة.",
  },
  AADSTS7000222: {
    code: "EXPIRED_CLIENT_SECRET",
    message: "سر التطبيق المسجّل منتهي الصلاحية.",
    remediation:
      "أنشئ سراً جديداً في Microsoft Entra بمدة صلاحية مناسبة، وحدّث MICROSOFT_CLIENT_SECRET، ثم أعد تشغيل الخدمة.",
  },
  AADSTS7000218: {
    code: "MISSING_CLIENT_SECRET",
    message: "لم يُرسل سر التطبيق مع الطلب.",
    remediation: "اضبط متغير البيئة MICROSOFT_CLIENT_SECRET على الخادم ثم أعد تشغيل الخدمة.",
  },
  AADSTS700016: {
    code: "APPLICATION_NOT_FOUND",
    message: "لم تجد Microsoft تطبيقاً بهذا المعرّف داخل المستأجر المحدد.",
    remediation:
      "تأكد من تطابق Client ID مع التطبيق المسجّل، وأن Tenant ID يشير إلى المستأجر الذي يحتوي التطبيق فعلاً.",
  },
  AADSTS900023: {
    code: "TENANT_NOT_FOUND",
    message: "معرّف المستأجر غير قابل للتحقق لدى Microsoft.",
    remediation: "صحّح Tenant ID في إعداد المزود بحيث يطابق Directory (tenant) ID في Entra.",
  },
  // Observed live from Microsoft when the tenant GUID does not exist.
  AADSTS90002: {
    code: "TENANT_NOT_FOUND",
    message: "تُفيد Microsoft بأن هذا المستأجر غير موجود في السحابة المستهدفة.",
    remediation:
      "استخدم Directory (tenant) ID من صفحة نظرة عامة في Entra، وتأكد من وجود اشتراك نشط للمستأجر.",
  },
};

/**
 * Verifies a Microsoft application credential pair without any user interaction.
 *
 * @param clientId       Application (client) ID.
 * @param clientSecret   Client secret VALUE.
 * @param tenantId       Directory (tenant) ID. A GUID is required; "common" and
 *                       "consumers" are rejected because client credentials are
 *                       only meaningful against a concrete tenant.
 * @param fetchImpl      Injectable fetch, used by tests to avoid network calls.
 */
export async function probeMicrosoftCredential(
  clientId: string,
  clientSecret: string,
  tenantId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CredentialProbeResult> {
  if (!clientSecret) {
    return {
      credentialValid: false,
      code: "MISSING_CLIENT_SECRET",
      providerError: null,
      aadstsCode: null,
      httpStatus: null,
      message: "لا يوجد سر تطبيق مضبوط على الخادم، ولذلك لا يمكن التحقق من الاعتماد.",
      remediation: "اضبط MICROSOFT_CLIENT_SECRET على الخادم ثم أعد تشغيل الخدمة.",
    };
  }

  const endpoint = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
        scope: "https://graph.microsoft.com/.default",
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return {
      credentialValid: false,
      code: "NETWORK_UNREACHABLE",
      providerError: null,
      aadstsCode: null,
      httpStatus: null,
      message: "تعذر الوصول إلى خدمة هوية Microsoft للتحقق من الاعتماد.",
      remediation: "تحقق من اتصال الخادم بالشبكة ومن السماح بالوصول إلى login.microsoftonline.com.",
    };
  }

  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    error_description?: string;
    access_token?: string;
  };

  if (response.ok && body.access_token) {
    return {
      credentialValid: true,
      code: "CREDENTIAL_VALID",
      providerError: null,
      aadstsCode: null,
      httpStatus: response.status,
      message:
        "قبلت Microsoft معرّف التطبيق وسر التطبيق. هذا يثبت صحة الاعتماد فقط، ولا يثبت اكتمال تسجيل الدخول التفاعلي.",
      remediation: "أكمل التحقق بتسجيل دخول تفاعلي فعلي لإثبات المسار من البداية إلى النهاية.",
    };
  }

  const description = body.error_description ?? "";
  const aadstsCode = AADSTS_PATTERN.exec(description)?.[0] ?? null;
  const mapped = aadstsCode ? AADSTS_MAP[aadstsCode] : undefined;

  if (mapped) {
    return {
      credentialValid: false,
      code: mapped.code,
      providerError: body.error ?? null,
      aadstsCode,
      httpStatus: response.status,
      message: mapped.message,
      remediation: mapped.remediation,
    };
  }

  // A tenant may withhold the application-permission grant while the credential
  // itself is valid. That is a consent matter, not a credential defect.
  if (body.error === "invalid_grant" || body.error === "unauthorized_client") {
    return {
      credentialValid: false,
      code: "INSUFFICIENT_GRANT",
      providerError: body.error,
      aadstsCode,
      httpStatus: response.status,
      message: "الاعتماد مقبول شكلاً لكن المستأجر لم يمنح الصلاحية المطلوبة لهذا الطلب.",
      remediation:
        "امنح موافقة المسؤول للتطبيق في Microsoft Entra، أو تحقق من الصلاحيات المطلوبة للتطبيق.",
    };
  }

  return {
    credentialValid: false,
    code: "UNEXPECTED_REJECTION",
    providerError: body.error ?? null,
    aadstsCode,
    httpStatus: response.status,
    message: "رفضت Microsoft الطلب لسبب غير مصنّف.",
    remediation:
      "راجع رسالة الخطأ الواردة من Microsoft عبر أداة التحقق في الخادم، وتأكد من تطابق معرّف التطبيق والمستأجر والسر.",
  };
}
