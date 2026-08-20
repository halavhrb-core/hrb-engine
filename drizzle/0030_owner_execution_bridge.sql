-- Owner Execution Bridge: one owner-only request ledger, separate from tenant data.
-- Requests contain only text that has passed the privacy gate; provider responses are
-- retained as sanitized receipts, while historical accountability remains in audit_trail.

BEGIN;

CREATE TABLE IF NOT EXISTS owner_execution_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id varchar(64) NOT NULL UNIQUE,
  owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  operation_class varchar(32) NOT NULL,
  status varchar(32) NOT NULL,
  task_text text NOT NULL,
  task_sha256 char(64) NOT NULL,
  provider varchar(64),
  external_job_id varchar(128),
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  recovery_state varchar(32) NOT NULL DEFAULT 'NONE',
  error_code varchar(128),
  receipt jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  dispatched_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT owner_execution_operation_class_check
    CHECK (operation_class IN ('READ_ONLY', 'EXECUTION')),
  CONSTRAINT owner_execution_status_check
    CHECK (status IN ('QUEUED', 'AWAITING_APPROVAL', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED', 'BLOCKED', 'CANCELLED')),
  CONSTRAINT owner_execution_attempts_check
    CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 10)
);

CREATE INDEX IF NOT EXISTS owner_execution_requests_owner_created_idx
  ON owner_execution_requests (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS owner_execution_requests_status_created_idx
  ON owner_execution_requests (status, created_at DESC);

COMMIT;
