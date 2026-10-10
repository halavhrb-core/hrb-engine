import { connect, constants, type ClientHttp2Session } from "node:http2";
import { importPKCS8, SignJWT } from "jose";

const DEFAULT_BUNDLE_ID = "com.halavhrb.hrb";
const TOKEN_TTL_MS = 45 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;

type ApnsEnvironment = "sandbox" | "production";

export type ApnsReadiness = {
  ready: boolean;
  environment: ApnsEnvironment | null;
  bundleId: string;
  missing: string[];
  invalid: string[];
};

export type ApnsSendResult = {
  ok: boolean;
  status: number;
  reason: string | null;
  retryable: boolean;
};

type ApnsConfiguration = {
  teamId: string;
  keyId: string;
  privateKeyPem: string;
  bundleId: string;
  environment: ApnsEnvironment;
};

let cachedProviderToken: {
  fingerprint: string;
  value: string;
  createdAt: number;
} | null = null;

function normalizeEnvironment(
  value: string | undefined
): ApnsEnvironment | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "sandbox" || normalized === "production")
    return normalized;
  return null;
}

function decodePrivateKey(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const decoded = Buffer.from(value.trim(), "base64").toString("utf8").trim();
    if (
      !decoded.includes("BEGIN PRIVATE KEY") ||
      !decoded.includes("END PRIVATE KEY")
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function getApnsReadiness(
  env: NodeJS.ProcessEnv = process.env
): ApnsReadiness {
  const missing: string[] = [];
  const invalid: string[] = [];

  const teamId = env.HRB_APNS_TEAM_ID?.trim();
  const keyId = env.HRB_APNS_KEY_ID?.trim();
  const privateKeyValue = env.HRB_APNS_PRIVATE_KEY_B64?.trim();
  const environmentValue = env.HRB_APNS_ENVIRONMENT?.trim();
  const environment = normalizeEnvironment(environmentValue);
  const bundleId = env.HRB_APNS_BUNDLE_ID?.trim() || DEFAULT_BUNDLE_ID;

  if (!teamId) missing.push("HRB_APNS_TEAM_ID");
  if (!keyId) missing.push("HRB_APNS_KEY_ID");
  if (!privateKeyValue) missing.push("HRB_APNS_PRIVATE_KEY_B64");
  if (!environmentValue) missing.push("HRB_APNS_ENVIRONMENT");

  if (teamId && !/^[A-Za-z0-9]{10}$/.test(teamId))
    invalid.push("HRB_APNS_TEAM_ID");
  if (keyId && !/^[A-Za-z0-9]{10}$/.test(keyId))
    invalid.push("HRB_APNS_KEY_ID");
  if (privateKeyValue && !decodePrivateKey(privateKeyValue)) {
    invalid.push("HRB_APNS_PRIVATE_KEY_B64");
  }
  if (environmentValue && !environment) invalid.push("HRB_APNS_ENVIRONMENT");
  if (!/^[A-Za-z0-9.-]{3,160}$/.test(bundleId))
    invalid.push("HRB_APNS_BUNDLE_ID");

  return {
    ready: missing.length === 0 && invalid.length === 0 && environment !== null,
    environment,
    bundleId,
    missing,
    invalid,
  };
}

function requireConfiguration(
  env: NodeJS.ProcessEnv = process.env
): ApnsConfiguration {
  const readiness = getApnsReadiness(env);
  if (!readiness.ready || !readiness.environment)
    throw new Error("APNS_NOT_READY");
  const privateKeyPem = decodePrivateKey(env.HRB_APNS_PRIVATE_KEY_B64);
  if (!privateKeyPem) throw new Error("APNS_PRIVATE_KEY_INVALID");
  return {
    teamId: env.HRB_APNS_TEAM_ID!.trim(),
    keyId: env.HRB_APNS_KEY_ID!.trim(),
    privateKeyPem,
    bundleId: readiness.bundleId,
    environment: readiness.environment,
  };
}

async function providerToken(config: ApnsConfiguration): Promise<string> {
  const fingerprint = `${config.teamId}:${config.keyId}:${config.environment}`;
  const now = Date.now();
  if (
    cachedProviderToken &&
    cachedProviderToken.fingerprint === fingerprint &&
    now - cachedProviderToken.createdAt < TOKEN_TTL_MS
  ) {
    return cachedProviderToken.value;
  }

  const key = await importPKCS8(config.privateKeyPem, "ES256");
  const value = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.keyId })
    .setIssuer(config.teamId)
    .setIssuedAt(Math.floor(now / 1000))
    .sign(key);

  cachedProviderToken = { fingerprint, value, createdAt: now };
  return value;
}

function apnsOrigin(environment: ApnsEnvironment): string {
  return environment === "production"
    ? "https://api.push.apple.com"
    : "https://api.sandbox.push.apple.com";
}

function parseReason(body: string): string | null {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    return typeof parsed.reason === "string" ? parsed.reason : null;
  } catch {
    return null;
  }
}

function retryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 503;
}

async function sendRequest(
  session: ClientHttp2Session,
  token: string,
  providerJwt: string,
  config: ApnsConfiguration,
  payload: string
): Promise<ApnsSendResult> {
  return new Promise(resolve => {
    let settled = false;
    let responseStatus = 0;
    let responseBody = "";

    const finish = (result: ApnsSendResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const request = session.request({
      [constants.HTTP2_HEADER_METHOD]: "POST",
      [constants.HTTP2_HEADER_PATH]: `/3/device/${encodeURIComponent(token)}`,
      authorization: `bearer ${providerJwt}`,
      "apns-topic": config.bundleId,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });

    request.setEncoding("utf8");
    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.close(constants.NGHTTP2_CANCEL);
      finish({ ok: false, status: 0, reason: "TIMEOUT", retryable: true });
    });
    request.on("response", headers => {
      responseStatus = Number(headers[constants.HTTP2_HEADER_STATUS] ?? 0);
    });
    request.on("data", chunk => {
      responseBody += String(chunk);
      if (responseBody.length > 4096)
        responseBody = responseBody.slice(0, 4096);
    });
    request.on("end", () => {
      finish({
        ok: responseStatus === 200,
        status: responseStatus,
        reason: parseReason(responseBody),
        retryable: retryableStatus(responseStatus),
      });
    });
    request.on("error", () => {
      finish({
        ok: false,
        status: responseStatus,
        reason: "NETWORK_ERROR",
        retryable: true,
      });
    });
    request.end(payload);
  });
}

export function isPermanentApnsTokenFailure(result: ApnsSendResult): boolean {
  return (
    result.status === 410 ||
    result.reason === "BadDeviceToken" ||
    result.reason === "DeviceTokenNotForTopic" ||
    result.reason === "Unregistered"
  );
}

export async function sendApnsAlert(input: {
  token: string;
  title: string;
  body: string;
  url?: string;
}): Promise<ApnsSendResult> {
  const config = requireConfiguration();
  const jwt = await providerToken(config);
  const payload = JSON.stringify({
    aps: {
      alert: { title: input.title, body: input.body },
      sound: "default",
    },
    ...(input.url ? { url: input.url } : {}),
  });

  if (Buffer.byteLength(payload, "utf8") > 4096) {
    return {
      ok: false,
      status: 0,
      reason: "PAYLOAD_TOO_LARGE",
      retryable: false,
    };
  }

  const session = connect(apnsOrigin(config.environment));
  return new Promise(resolve => {
    let settled = false;
    const finish = (result: ApnsSendResult) => {
      if (settled) return;
      settled = true;
      try {
        session.close();
      } catch {
        // Cleanup cannot replace the delivery result.
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        session.destroy();
      } catch {
        // Ignore cleanup failure.
      }
      finish({
        ok: false,
        status: 0,
        reason: "CONNECTION_TIMEOUT",
        retryable: true,
      });
    }, REQUEST_TIMEOUT_MS + 2_000);

    session.once("connect", () => {
      void sendRequest(session, input.token, jwt, config, payload)
        .then(result => {
          clearTimeout(timer);
          finish(result);
        })
        .catch(() => {
          clearTimeout(timer);
          finish({
            ok: false,
            status: 0,
            reason: "NETWORK_ERROR",
            retryable: true,
          });
        });
    });
    session.once("error", () => {
      clearTimeout(timer);
      finish({
        ok: false,
        status: 0,
        reason: "NETWORK_ERROR",
        retryable: true,
      });
    });
  });
}
