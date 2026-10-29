export const SMART_CAPTURE_MULTIPART_PART_URL_MAX_SECONDS = 15 * 60;

/**
 * Returns a provider URL lifetime that ends no later than the durable upload
 * session. Flooring is intentional: rounding up by even one second would leave
 * a write capability alive after server-side expiry.
 */
export function smartCaptureMultipartPartUrlTtlSeconds(
  expiresAt: Date | string,
  nowMs = Date.now(),
): number {
  const remainingSessionSeconds = Math.floor(
    (new Date(expiresAt).getTime() - nowMs) / 1000,
  );
  if (!Number.isFinite(remainingSessionSeconds)) return 0;
  return Math.max(
    0,
    Math.min(
      SMART_CAPTURE_MULTIPART_PART_URL_MAX_SECONDS,
      remainingSessionSeconds,
    ),
  );
}
