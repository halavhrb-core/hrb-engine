import { isIP } from "node:net";

const LOOPBACK_V4_FIRST_OCTET = 127;

export function validateDisposableWhatsAppDatabaseUrl(databaseUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_URL_INVALID");
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_PROTOCOL_INVALID");
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  const ipVersion = isIP(hostname);
  const loopback =
    (ipVersion === 4 &&
      Number.parseInt(hostname.split(".")[0] ?? "", 10) ===
        LOOPBACK_V4_FIRST_OCTET) ||
    (ipVersion === 6 && hostname === "::1");
  if (!loopback) {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_LOOPBACK_REQUIRED");
  }
  if (!parsed.port) {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_PORT_REQUIRED");
  }
  if (parsed.pathname !== "/hrb_test") {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_NAME_INVALID");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("WHATSAPP_DISPOSABLE_DATABASE_OPTIONS_FORBIDDEN");
  }
  return parsed;
}
