-- HRB AI Business Services: action ledger + approval queue.
-- Additive, tenant-scoped, PostgreSQL only. No external action is dispatched by this migration.

BEGIN;

CREATE TABLE IF NOT EXISTS ai_business_service_actions (
  action_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  requested_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  service_id varchar(64) NOT NULL,
  action_mode varchar(16) NOT NULL,
  execution_policy varchar(48) NOT NULL,
  status varchar(32) NOT NULL,
  request_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  approval_required boolean NOT NULL DEFAULT false,
  approved_by integer REFERENCES users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  idempotency_key varchar(96) NOT NULL,
  correlation_id varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_business_service_mode_check
    CHECK (action_mode IN ('OPINION','PROPOSE','PREPARE','EXECUTE')),
  CONSTRAINT ai_business_service_policy_check
    CHECK (execution_policy IN ('READ_ONLY_ANALYSIS','INTERNAL_ARTIFACT','APPROVAL_GATED_EXTERNAL_EFFECT')),
  CONSTRAINT ai_business_service_status_check
    CHECK (status IN ('PROCESSING','NEEDS_INPUT','READY','COMPLETED_READ_ONLY','PREPARED_INTERNAL','AWAITING_APPROVAL','APPROVED_PENDING_DISPATCH','BLOCKED','FAILED','CANCELLED')),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS ai_business_service_actions_tenant_created_idx
  ON ai_business_service_actions (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ai_business_service_actions_tenant_status_idx
  ON ai_business_service_actions (tenant_id, status, created_at DESC);

COMMIT;
