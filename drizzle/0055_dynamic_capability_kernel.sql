-- 0055: Dynamic capability kernel for opaque action links / QR payloads and
-- idempotent automation tasks.
--
-- Additive only. Public-facing action URLs carry only a high-entropy opaque token;
-- tenant identity, destination and purpose remain server-side. Consumption receipts
-- are append-only evidence. Automation tasks are tenant-bound and deduplicated.
-- No external provider, payment, secret or real customer data is introduced by
-- this migration.

BEGIN;

CREATE TABLE IF NOT EXISTS dynamic_action_tokens (
  action_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  purpose varchar(32) NOT NULL,
  target_path varchar(1024) NOT NULL,
  token_hash char(64) NOT NULL,
  code_hash char(64) NOT NULL,
  issued_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  max_uses integer NOT NULL DEFAULT 1,
  usage_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by integer REFERENCES users(id) ON DELETE RESTRICT,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dynamic_action_tokens_purpose_ck CHECK (purpose IN (
    'LOGIN_HANDOFF', 'DEVICE_PAIR', 'INVITE', 'TASK', 'COUPON', 'REFERRAL',
    'LOYALTY_REWARD', 'DOCUMENT', 'RECEIPT', 'CHECKIN', 'GENERIC_ACTION'
  )),
  CONSTRAINT dynamic_action_tokens_target_ck CHECK (
    target_path LIKE '/%' AND target_path NOT LIKE '//%' AND position(E'\\\\' in target_path) = 0
  ),
  CONSTRAINT dynamic_action_tokens_usage_ck CHECK (
    max_uses BETWEEN 1 AND 1000000 AND usage_count BETWEEN 0 AND max_uses
  ),
  CONSTRAINT dynamic_action_tokens_expiry_ck CHECK (expires_at > created_at),
  CONSTRAINT dynamic_action_tokens_revoke_actor_ck CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS dynamic_action_tokens_token_hash_uq
  ON dynamic_action_tokens (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS dynamic_action_tokens_code_hash_uq
  ON dynamic_action_tokens (code_hash);
CREATE UNIQUE INDEX IF NOT EXISTS dynamic_action_tokens_action_tenant_uq
  ON dynamic_action_tokens (action_id, tenant_id);
CREATE INDEX IF NOT EXISTS dynamic_action_tokens_tenant_state_idx
  ON dynamic_action_tokens (tenant_id, purpose, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS dynamic_action_consumptions (
  consumption_id uuid PRIMARY KEY,
  action_id uuid NOT NULL,
  tenant_id varchar(64) NOT NULL,
  consumed_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  use_number integer NOT NULL,
  result varchar(32) NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dynamic_action_consumptions_action_fk
    FOREIGN KEY (action_id, tenant_id)
    REFERENCES dynamic_action_tokens(action_id, tenant_id)
    ON DELETE RESTRICT,
  CONSTRAINT dynamic_action_consumptions_result_ck CHECK (result IN ('ACCEPTED', 'REJECTED')),
  CONSTRAINT dynamic_action_consumptions_use_number_ck CHECK (use_number >= 1),
  CONSTRAINT dynamic_action_consumptions_action_use_uq UNIQUE (action_id, use_number)
);

CREATE INDEX IF NOT EXISTS dynamic_action_consumptions_tenant_time_idx
  ON dynamic_action_consumptions (tenant_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS capability_tasks (
  task_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  event varchar(40) NOT NULL,
  entity_ref varchar(128) NOT NULL,
  dedupe_key char(64) NOT NULL,
  title varchar(256) NOT NULL,
  priority varchar(16) NOT NULL DEFAULT 'NORMAL',
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  action_target varchar(1024) NOT NULL,
  due_at timestamptz NOT NULL,
  assigned_to integer REFERENCES users(id) ON DELETE RESTRICT,
  created_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  completed_by integer REFERENCES users(id) ON DELETE RESTRICT,
  completed_at timestamptz,
  cancelled_by integer REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT capability_tasks_event_ck CHECK (event IN (
    'LOW_STOCK', 'DOCUMENT_EXPIRING', 'INVOICE_MISMATCH',
    'CUSTOMER_ONBOARDING', 'SLA_BREACH', 'QR_SCANNED'
  )),
  CONSTRAINT capability_tasks_priority_ck CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')),
  CONSTRAINT capability_tasks_status_ck CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  CONSTRAINT capability_tasks_target_ck CHECK (
    action_target LIKE '/%' AND action_target NOT LIKE '//%' AND position(E'\\\\' in action_target) = 0
  ),
  CONSTRAINT capability_tasks_completion_ck CHECK (
    (status = 'COMPLETED' AND completed_at IS NOT NULL AND completed_by IS NOT NULL)
    OR (status <> 'COMPLETED' AND completed_at IS NULL AND completed_by IS NULL)
  ),
  CONSTRAINT capability_tasks_cancellation_ck CHECK (
    (status = 'CANCELLED' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)
    OR (status <> 'CANCELLED' AND cancelled_at IS NULL AND cancelled_by IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS capability_tasks_tenant_active_dedupe_uq
  ON capability_tasks (tenant_id, dedupe_key)
  WHERE status IN ('PENDING', 'IN_PROGRESS');
CREATE INDEX IF NOT EXISTS capability_tasks_tenant_status_due_idx
  ON capability_tasks (tenant_id, status, due_at, created_at DESC);
CREATE INDEX IF NOT EXISTS capability_tasks_assignee_status_idx
  ON capability_tasks (tenant_id, assigned_to, status, due_at)
  WHERE assigned_to IS NOT NULL;

-- Consumption evidence is immutable. State changes belong on the token row;
-- receipts must remain historical evidence. The trigger is added only if absent;
-- no existing trigger is dropped or replaced by this additive migration.
CREATE OR REPLACE FUNCTION prevent_dynamic_action_consumption_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'dynamic_action_consumptions is append-only';
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'dynamic_action_consumptions_no_update'
      AND tgrelid = 'dynamic_action_consumptions'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER dynamic_action_consumptions_no_update
    BEFORE UPDATE OR DELETE ON dynamic_action_consumptions
    FOR EACH ROW EXECUTE FUNCTION prevent_dynamic_action_consumption_mutation();
  END IF;
END $$;

COMMIT;
