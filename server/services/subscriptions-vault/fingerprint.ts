import { createHash } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function fingerprint(reason: string): string {
  return sha256(reason).slice(0, 16);
}
