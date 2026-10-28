import type { ConnectionCredentials } from "../../shared/connection-setup";

export type CustomerCredentialProof = {
  verified: boolean;
  code: string;
  providerIdentity?: string;
};

function normalizeProviderIdentity(value: unknown): string | undefined {
  if (typeof value === "number")
    return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized.length > 0 &&
    normalized.length <= 256 &&
    /^[A-Za-z0-9._:-]+$/.test(normalized)
    ? normalized
    : undefined;
}

export async function probeCustomerCredential(
  input: ConnectionCredentials,
  request: typeof fetch = fetch
): Promise<CustomerCredentialProof> {
  let url: string;
  let headers: Record<string, string> = { Accept: "application/json" };
  if (input.integrationId === "telegram") {
    url = "https://api.telegram.org/bot" + input.accessToken + "/getMe";
  } else if (input.integrationId === "salla") {
    url = "https://accounts.salla.sa/oauth2/user/info";
    headers.Authorization = "Bearer " + input.accessToken;
  } else if (input.integrationId === "whatsapp") {
    url =
      "https://graph.facebook.com/" +
      input.graphVersion +
      "/" +
      input.phoneNumberId +
      "?fields=id";
    headers.Authorization = "Bearer " + input.accessToken;
  } else {
    url = "https://api.zid.sa/v1/managers/account/profile";
    headers.Authorization = "Bearer " + input.authorizationToken;
    headers["X-Manager-Token"] = input.accessToken;
  }
  try {
    const response = await request(url, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      return {
        verified: false,
        code:
          response.status === 429
            ? "RATE_LIMITED"
            : response.status === 401 || response.status === 403
              ? "AUTH_FAILED"
              : "PROVIDER_UNAVAILABLE",
      };
    const body = (await response.json()) as Record<string, unknown>;
    const result = body.result as Record<string, unknown> | undefined;
    const data = body.data as Record<string, unknown> | undefined;
    const user = body.user as Record<string, unknown> | undefined;
    const providerIdentity =
      input.integrationId === "telegram"
        ? normalizeProviderIdentity(result?.id)
        : input.integrationId === "salla"
          ? normalizeProviderIdentity(body.id ?? data?.id)
          : input.integrationId === "whatsapp"
            ? normalizeProviderIdentity(body.id)
            : normalizeProviderIdentity(user?.id);
    const valid =
      input.integrationId === "telegram"
        ? body.ok === true &&
          result?.is_bot === true &&
          Boolean(providerIdentity)
        : input.integrationId === "salla"
          ? Boolean(providerIdentity) && body.success !== false
          : input.integrationId === "whatsapp"
            ? providerIdentity === input.phoneNumberId
            : body.status === "object" && Boolean(providerIdentity);
    return {
      verified: valid,
      code: valid ? "AUTH_VERIFIED_SYNC_UNTESTED" : "INVALID_PROVIDER_RESPONSE",
      ...(valid ? { providerIdentity } : {}),
    };
  } catch {
    return { verified: false, code: "PROVIDER_UNREACHABLE" };
  }
}
