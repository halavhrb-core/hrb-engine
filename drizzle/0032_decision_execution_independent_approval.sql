-- HRB Decision → Owner Execution bridge.
-- A Decision Pulse approval may create a linked execution request, but this migration
-- intentionally never authorizes dispatch. The execution bridge requires a second,
-- independent owner confirmation before any outbound call.

BEGIN;

ALTER TABLE owner_execution_requests
  ADD COLUMN IF NOT EXISTS tenant_id varchar(64),
  ADD COLUMN IF NOT EXISTS decision_id uuid,
  ADD COLUMN IF NOT EXISTS linked_at timestamptz,
  ADD COLUMN IF NOT EXISTS independent_approval_at timestamptz,
  ADD COLUMN IF NOT EXISTS authorization_sha256 varchar(64);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'owner_execution_requests_decision_fk'
  ) THEN
    ALTER TABLE owner_execution_requests
      ADD CONSTRAINT owner_execution_requests_decision_fk
      FOREIGN KEY (decision_id) REFERENCES decision_pulse_cases(decision_id) ON DELETE RESTRICT;
  END IF;
END
$$;

ALTER TABLE owner_execution_requests
  DROP CONSTRAINT IF EXISTS owner_execution_linked_decision_scope_check;
ALTER TABLE owner_execution_requests
  ADD CONSTRAINT owner_execution_linked_decision_scope_check
  CHECK (
    (decision_id IS NULL AND linked_at IS NULL)
    OR (decision_id IS NOT NULL AND tenant_id IS NOT NULL AND linked_at IS NOT NULL)
  );

CREATE UNIQUE INDEX IF NOT EXISTS owner_execution_decision_unique_idx
  ON owner_execution_requests (decision_id)
  WHERE decision_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS owner_execution_tenant_status_created_idx
  ON owner_execution_requests (tenant_id, status, created_at DESC)
  WHERE tenant_id IS NOT NULL;

COMMIT;
