// Cloud Run injects pinned Secret Manager versions at startup. Do not print any values.
import { pathToFileURL } from "node:url";

function postgresConnection(value) {
  try {
    if (!value || /\s/.test(value)) return false;
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) &&
      Boolean(url.hostname || url.searchParams.get("host")) && url.pathname.length > 1;
  } catch {
    return false;
  }
}

const hexKey = /^[a-f0-9]{64}$/i;

// server/_core/secretCrypto.ts also accepts a 32-byte Base64 key.
// Reject malformed input that Node's permissive decoder would silently skip.
function secretEncryptionKey(value) {
  const key = value?.trim() ?? "";
  if (hexKey.test(key)) return true;
  if (!/^[A-Za-z0-9+/_-]{43}=?$/.test(key)) return false;
  const normalized = key.replace(/-/g, "+").replace(/_/g, "/").padEnd(44, "=");
  const bytes = Buffer.from(normalized, "base64");
  return bytes.length === 32 && bytes.toString("base64") === normalized;
}

export function invalidRuntimeKeys(env) {
  const invalid = [];
  if (!postgresConnection(env.DATABASE_URL)) invalid.push("DATABASE_URL");
  if ((env.JWT_SECRET?.trim().length ?? 0) < 32) invalid.push("JWT_SECRET");
  if (!hexKey.test(env.HRB_ENCRYPTION_KEY ?? "")) invalid.push("HRB_ENCRYPTION_KEY");
  if (!secretEncryptionKey(env.HRB_SECRET_ENCRYPTION_KEY)) invalid.push("HRB_SECRET_ENCRYPTION_KEY");
  return invalid;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const invalid = invalidRuntimeKeys(process.env);
  if (invalid.length) {
    console.error("HRB runtime preflight failed for " + invalid.join(", "));
    process.exitCode = 1;
  } else {
    console.log("HRB runtime preflight passed");
  }
}
