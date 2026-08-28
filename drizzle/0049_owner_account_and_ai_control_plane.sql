-- 0049_owner_account_and_ai_control_plane.sql
-- Additive owner/account UX and AI traceability foundation.
-- PostgreSQL only. No DROP, DELETE, provider call, or external data movement.

BEGIN;

CREATE TABLE IF NOT EXISTS user_experience_preferences (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme varchar(16) NOT NULL DEFAULT 'system'
    CHECK (theme IN ('system','light','dark')),
  language varchar(8) NOT NULL DEFAULT 'ar'
    CHECK (language IN ('ar','en')),
  push_notifications boolean NOT NULL DEFAULT false,
  do_not_disturb boolean NOT NULL DEFAULT false,
  out_of_office boolean NOT NULL DEFAULT false,
  out_of_office_until timestamptz,
  camera_capture_enabled boolean NOT NULL DEFAULT false,
  offline_shell_enabled boolean NOT NULL DEFAULT false,
  local_file_access_enabled boolean NOT NULL DEFAULT false,
  beta_channel boolean NOT NULL DEFAULT false,
  app_icon_variant varchar(24) NOT NULL DEFAULT 'primary'
    CHECK (app_icon_variant IN ('primary','dark','wireframe')),
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_closure_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id varchar(64),
  reason text,
  status varchar(24) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','CANCELLED','APPROVED','REJECTED','COMPLETED')),
  requested_at timestamptz NOT NULL DEFAULT NOW(),
  reviewed_at timestamptz,
  reviewed_by varchar(128),
  completed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS account_closure_one_pending_uq
  ON account_closure_requests (user_id)
  WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS account_support_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id varchar(64),
  subject varchar(180) NOT NULL,
  message text NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS account_support_user_created_idx
  ON account_support_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS account_support_tenant_status_idx
  ON account_support_requests (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS document_signature_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  requested_by integer NOT NULL REFERENCES users(id),
  title varchar(240) NOT NULL,
  recipient_name varchar(180),
  recipient_email varchar(320),
  document_reference varchar(240),
  status varchar(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','PENDING','SIGNED','DECLINED','CANCELLED','EXPIRED')),
  expires_at timestamptz,
  signed_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS document_signature_tenant_created_idx
  ON document_signature_requests (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS document_signature_tenant_status_idx
  ON document_signature_requests (tenant_id, status, created_at DESC);

-- Preserve the existing AI ledger and enrich it with attribution fields.
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS provider_name varchar(64);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS user_id varchar(64);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS session_id varchar(64);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS agent_id varchar(96);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS workflow_id varchar(128);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS correlation_id varchar(64);
ALTER TABLE ai_usage_log ADD COLUMN IF NOT EXISTS request_kind varchar(64) NOT NULL DEFAULT 'chat_completion';
CREATE INDEX IF NOT EXISTS ai_usage_tenant_correlation_idx
  ON ai_usage_log (tenant_id, correlation_id);
CREATE INDEX IF NOT EXISTS ai_usage_tenant_agent_created_idx
  ON ai_usage_log (tenant_id, agent_id, created_at DESC);

COMMIT;
