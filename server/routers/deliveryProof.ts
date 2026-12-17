import { crc32 } from "node:zlib";
import { createHash, randomUUID } from "node:crypto";

export const MAX_PROOF_BYTES = 4 * 1024 * 1024;
export const PROOF_PROTOCOL = "hrb.delivery.photo.v1";
type ContentType = "image/jpeg" | "image/png";
type Store = Pick<typeof import("../storage"), "storagePut" | "verifyStoredObject" | "getStoredObjectBuffer">;

function sha(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

function prefix(tenantId: string, shipmentId: number) {
  if (!/^[a-z0-9][a-z0-9_-]{2,63}$/i.test(tenantId) || !Number.isSafeInteger(shipmentId) || shipmentId < 1) {
    throw new Error("INVALID_PROOF_SCOPE");
  }
  return "tenants/" + tenantId + "/delivery-proof/" + shipmentId + "/";
}

// Structural checks only, not a full decoder or identity verification.
function imageFormat(data: Buffer): ContentType | null {
  if (data.length < 32 || data.length > MAX_PROOF_BYTES) return null;
  if (data.readUIntBE(0, 3) === 0xffd8ff && data.readUInt16BE(data.length - 2) === 0xffd9) {
    let frame = false;
    for (let i = 2; i + 4 < data.length; ) {
      if (data[i] !== 0xff) return null;
      const marker = data[i + 1];
      if (marker === 0xff) { i++; continue; }
      const len = data.readUInt16BE(i + 2);
      if (len < 2 || i + len + 2 > data.length - 2) return null;
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (len < 11 || !data.readUInt16BE(i + 5) || !data.readUInt16BE(i + 7)) return null;
        frame = true;
      }
      if (marker === 0xda) return frame && len >= 8 && i + len + 2 < data.length - 2 ? "image/jpeg" : null;
      i += len + 2;
    }
    return null;
  }
  if (data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
  let payload = false;
  for (let i = 8; i + 12 <= data.length; ) {
    const len = data.readUInt32BE(i);
    const next = i + len + 12;
    if (next > data.length || crc32(data.subarray(i + 4, next - 4)) !== data.readUInt32BE(next - 4)) return null;
    const type = data.subarray(i + 4, i + 8).toString("latin1");
    if (i === 8 && (type !== "IHDR" || len !== 13 || !data.readUInt32BE(i + 8) || !data.readUInt32BE(i + 12))) return null;
    if (type === "IDAT" && len > 0) payload = true;
    if (type === "IEND") return payload && !len && next === data.length ? "image/png" : null;
    i = next;
  }
  return null;
}

export function parseDeliveryImage(encoded: string, contentType: ContentType) {
  if (!encoded || encoded.length > Math.ceil(MAX_PROOF_BYTES / 3) * 4 || encoded.length % 4 !== 0) return null;
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded || imageFormat(bytes) !== contentType) return null;
  return { bytes, contentType, digest: sha(bytes) };
}

export function evidenceRef(shipmentId: number, digest: string) {
  return "pod:v1:" + shipmentId + ":" + digest;
}

export async function readDeliveryImage(
  store: Store, tenantId: string, shipmentId: number, digest: string | null, metadata: unknown,
) {
  const m = metadata as Record<string, unknown> | null;
  const root = prefix(tenantId, shipmentId);
  if (!digest || !/^[a-f0-9]{64}$/.test(digest)
    || !m || m.protocol !== PROOF_PROTOCOL || typeof m.key !== "string" || !m.key.startsWith(root)
    || !/^[0-9a-f-]{36}_[a-f0-9]{8}\.(jpg|png)$/.test(m.key.slice(root.length))
    || (m.contentType !== "image/jpeg" && m.contentType !== "image/png")
    || typeof m.size !== "number" || !Number.isSafeInteger(m.size) || m.size < 32 || m.size > MAX_PROOF_BYTES) {
    throw new Error("INVALID_PROOF_RECORD");
  }
  const head = await store.verifyStoredObject({
    key: m.key, expectedContentType: m.contentType, expectedSize: m.size, sizeToleranceBytes: 0,
  });
  if (head.size !== m.size || head.contentType?.split(";")[0].trim().toLowerCase() !== m.contentType) {
    throw new Error("PROOF_METADATA_MISMATCH");
  }
  const bytes = await store.getStoredObjectBuffer(m.key);
  if (bytes.length !== m.size || sha(bytes) !== digest || imageFormat(bytes) !== m.contentType) {
    throw new Error("PROOF_CONTENT_MISMATCH");
  }
  return { bytes, contentType: m.contentType };
}

export async function persistDeliveryImage(
  store: Store, tenantId: string, shipmentId: number, image: NonNullable<ReturnType<typeof parseDeliveryImage>>,
) {
  const ext = image.contentType === "image/jpeg" ? ".jpg" : ".png";
  const root = prefix(tenantId, shipmentId);
  const nonce = randomUUID();
  const { key } = await store.storagePut(root + nonce + ext, image.bytes, image.contentType);
  if (!key.startsWith(root + nonce + "_") || !key.endsWith(ext)) throw new Error("PROOF_KEY_MISMATCH");
  const metadata = { protocol: PROOF_PROTOCOL, key, contentType: image.contentType, size: image.bytes.length };
  await readDeliveryImage(store, tenantId, shipmentId, image.digest, metadata);
  return { ...metadata, verifiedAt: Date.now() };
}
