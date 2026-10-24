export const SITE_RECORDING_DELETE_LEASE_MS = 15 * 60 * 1000;

export type SiteRecordingDeletionState = {
  status: string;
  deleteClaimedAt?: Date | string | null;
};

export function siteRecordingDeleteLeaseCutoff(now: Date): Date {
  const timestamp = now.getTime();
  if (!Number.isFinite(timestamp)) {
    throw new Error("SITE_RECORDING_DELETE_NOW_INVALID");
  }
  return new Date(timestamp - SITE_RECORDING_DELETE_LEASE_MS);
}

export function isSiteRecordingDeletionClaimable(
  row: SiteRecordingDeletionState,
  now: Date,
): boolean {
  if (row.status === "AVAILABLE" || row.status === "DELETE_FAILED") {
    return true;
  }
  if (row.status !== "DELETING" || !row.deleteClaimedAt) {
    return false;
  }
  const claimedAt = new Date(row.deleteClaimedAt).getTime();
  return (
    Number.isFinite(claimedAt) &&
    claimedAt <= siteRecordingDeleteLeaseCutoff(now).getTime()
  );
}
