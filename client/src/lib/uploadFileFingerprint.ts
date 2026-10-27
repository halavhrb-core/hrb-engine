export type UploadFingerprintFile = {
  name: string;
  type: string;
  size: number;
  lastModified: number;
  slice(start?: number, end?: number, contentType?: string): Blob;
};

export async function fingerprintUploadFile(
  file: UploadFingerprintFile,
): Promise<string> {
  const bytes = await file.slice(0, file.size, file.type).arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const digestHex = Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return [
    "v2",
    file.name,
    file.type,
    file.size,
    file.lastModified,
    digestHex,
  ].join(":");
}
