export const SITE_RECORDING_PLAYBACK_MAX_TTL_SECONDS = 5 * 60;
export const SITE_RECORDING_PLAYBACK_SIGNING_MARGIN_SECONDS = 5;

export function siteRecordingPlaybackTtlSeconds(
  retentionExpiresAt: Date | string | null | undefined,
  now: Date,
): number {
  const expiresAt = new Date(retentionExpiresAt ?? "").getTime();
  const nowAt = now.getTime();
  if (!Number.isFinite(expiresAt) || !Number.isFinite(nowAt)) {
    return 0;
  }
  const remainingWholeSeconds =
    Math.floor((expiresAt - nowAt) / 1000) -
    SITE_RECORDING_PLAYBACK_SIGNING_MARGIN_SECONDS;
  if (remainingWholeSeconds < 1) return 0;
  return Math.min(
    SITE_RECORDING_PLAYBACK_MAX_TTL_SECONDS,
    remainingWholeSeconds,
  );
}
