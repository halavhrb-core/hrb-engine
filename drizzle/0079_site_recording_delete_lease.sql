BEGIN;

ALTER TABLE site_live_recordings
  ADD COLUMN IF NOT EXISTS delete_claimed_at timestamptz;

-- Preserve active legacy removals during rollout while making every pre-existing
-- DELETING row recoverable after the same bounded grace period.
UPDATE site_live_recordings
SET delete_claimed_at = now()
WHERE status = 'DELETING'
  AND delete_claimed_at IS NULL;

ALTER TABLE site_live_recordings
  DROP CONSTRAINT IF EXISTS site_live_recordings_lifecycle_ck;

ALTER TABLE site_live_recordings
  ADD CONSTRAINT site_live_recordings_lifecycle_ck CHECK (
    (status = 'UPLOADING' AND verified_at IS NULL
      AND delete_claimed_at IS NULL AND deleted_at IS NULL)
    OR (status IN ('AVAILABLE','DELETE_FAILED')
      AND verified_at IS NOT NULL
      AND delete_claimed_at IS NULL AND deleted_at IS NULL)
    OR (status = 'DELETING' AND verified_at IS NOT NULL
      AND delete_claimed_at IS NOT NULL AND deleted_at IS NULL)
    OR (status = 'DELETED' AND verified_at IS NOT NULL
      AND delete_claimed_at IS NULL AND deleted_at IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS site_live_recordings_delete_claim_idx
  ON site_live_recordings(tenant_id, delete_claimed_at)
  WHERE status = 'DELETING';

COMMIT;
