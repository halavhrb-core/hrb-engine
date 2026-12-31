import { socialProbeTarget, socialProofMatches } from "./socialCredentialProbe";
import type { ConnectionCredentials } from "../../shared/connection-setup";

export async function probeCustomerCredential(
  input: ConnectionCredentials,
  request: typeof fetch = fetch
) {
  let url: string;
  let headers: Record<string, string> = { Accept: "application/json" };
  const social = socialProbeTarget(input);
  if (social) {
    url = social;
    headers.Authorization = "Bearer " + input.accessToken;
  } else if (input.integrationId === "telegram") {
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
  } else if (input.integrationId === "zid") {
    url = "https://api.zid.sa/v1/managers/account/profile";
    headers.Authorization = "Bearer " + input.authorizationToken;
    headers["X-Manager-Token"] = input.accessToken;
  } else {
    return { verified: false, code: "UNSUPPORTED_OR_INCOMPLETE_AUTH" };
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
    const valid =
      social ? socialProofMatches(input, body) : input.integrationId === "telegram"
        ? body.ok === true &&
          result?.is_bot === true &&
          typeof result?.id === "number"
        : input.integrationId === "salla"
          ? (typeof body.id === "number" ||
              typeof body.id === "string" ||
              typeof data?.id === "number" ||
              typeof data?.id === "string") &&
            body.success !== false
          : input.integrationId === "whatsapp"
            ? body.id === input.phoneNumberId
            : body.status === "object" &&
              (typeof user?.id === "number" || typeof user?.id === "string");
    return {
      verified: valid,
      code: valid ? "AUTH_VERIFIED_SYNC_UNTESTED" : "INVALID_PROVIDER_RESPONSE",
    };
  } catch {
    // URLs, provider errors and credentials must never reach logs or the caller.
    return { verified: false, code: "PROVIDER_UNREACHABLE" };
  }
}
