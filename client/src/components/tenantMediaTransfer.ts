import { advisorRef, advisorTypes, maxAdvisorBytes, type AdvisorType, type MediaMeta } from "../../../shared/advisorMedia.ts";

export type TransferGateway = {
  prepare: (input: MediaMeta) => Promise<{ uploadUrl: string; ref: string }>;
  confirm: (input: MediaMeta & {ref: string}) => Promise<{ref: string}>;
};

export function tenantMediaEligible(file: File) {
  return file.size > 0 && file.size <= maxAdvisorBytes && advisorTypes.some(value => value === file.type);
}

// A metadata request, one direct PUT to the configured store, then a server
// verification. The browser sends Content-Length from File.size automatically.
export async function transferTenantMedia(file: File, gateway: TransferGateway, signal: AbortSignal) {
  if (!tenantMediaEligible(file)) throw new Error("UNSUPPORTED_MEDIA");
  signal.throwIfAborted();
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const meta: MediaMeta = { contentType: file.type as AdvisorType, contentLength: file.size,
    checksum: btoa(String.fromCharCode(...new Uint8Array(digest))) };
  signal.throwIfAborted();
  const prepared = await gateway.prepare(meta);
  signal.throwIfAborted();
  const url = new URL(prepared.uploadUrl);
  if (!advisorRef.test(prepared.ref) || url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("INVALID_UPLOAD");
  const response = await fetch(url, {
    method: "PUT", body: file, signal, credentials: "omit", cache: "no-store",
    redirect: "error", referrerPolicy: "no-referrer",
    headers: { "Content-Type": meta.contentType, "If-None-Match": "*", "Content-Disposition": "attachment", "x-amz-checksum-sha256": meta.checksum },
  });
  if (!response.ok) throw new Error("PUT_FAILED");
  signal.throwIfAborted();
  const verified = await gateway.confirm({ ...meta, ref: prepared.ref });
  signal.throwIfAborted();
  if (verified.ref !== prepared.ref) throw new Error("UNVERIFIED");
  return verified.ref;
}

export const mediaLabel = (ref: string) => "مرجع مرفق خاص في مَدار [" + ref + "]";

export function privateReferences(text: string) {
  const value = text.trim();
  if (advisorRef.test(value)) return { refs: [value], onlyReferences: true };
  const refs = new Set<string>();
  const rest = value.replace(/مرجع مرفق خاص في مَدار \[([a-f0-9]{32}_[a-f0-9]{8})\]/gu,
    (_, ref: string) => { refs.add(ref); return ""; });
  return { refs: Array.from(refs), onlyReferences: refs.size > 0 && !rest.trim() };
}

type Reader = (input: {ref: string}) => Promise<{downloadUrl: string; size: number; contentType: string}>;
export async function readPrivateMedia(ref: string, read: Reader, signal: AbortSignal) {
  if (!advisorRef.test(ref)) throw new Error("INVALID_RECEIPT");
  signal.throwIfAborted();
  const {downloadUrl, size, contentType} = await read({ ref });
  const url = new URL(downloadUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.hash ||
      !advisorTypes.some(type => type === contentType) || !Number.isSafeInteger(size) || size < 1 || size > maxAdvisorBytes)
    throw new Error("INVALID_OBJECT");
  signal.throwIfAborted();
  const response = await fetch(url, { signal, credentials: "omit", cache: "no-store",
    referrerPolicy: "no-referrer", redirect: "error" });
  const length = response.headers.get("content-length");
  if (!response.ok || (length !== null && Number(length) !== size) ||
      response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== contentType)
    throw new Error("INVALID_DOWNLOAD");
  const blob = await response.blob();
  signal.throwIfAborted();
  if (blob.size !== size) throw new Error("INCOMPLETE_DOWNLOAD");
  const ext = contentType === "application/pdf" ? "pdf" : contentType === "video/quicktime" ? "mov" : contentType.split("/")[1];
  return new File([blob], "madar-media." + ext, { type: contentType });
}
