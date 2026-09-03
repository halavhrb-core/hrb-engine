-- HRB Support Bridge: subscriber-consented, tenant-isolated remote assistance.
-- Screen media is never persisted here; support_signals contains only short-lived
-- WebRTC negotiation messages. Device identifiers are server-side hashes.

BEGIN;

CREATE TABLE IF NOT EXISTS support_devices (
  device_id varchar(64) PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  enrolled_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  installation_hash char(64) NOT NULL,
  display_name varchar(120) NOT NULL,
  device_class varchar(32) NOT NULL,
  platform varchar(80),
  browser varchar(80),
  agent_version varchar(32),
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  trust_state varchar(24) NOT NULL DEFAULT 'VERIFIED_SESSION',
  last_context jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_devices_class_chk CHECK (device_class IN ('BROWSER','DESKTOP_AGENT','MOBILE_AGENT','MANAGED_DEVICE')),
  CONSTRAINT support_devices_trust_chk CHECK (trust_state IN ('VERIFIED_SESSION','ATTESTED','REVOKED')),
  CONSTRAINT support_devices_capabilities_array_chk CHECK (jsonb_typeof(capabilities) = 'array'),
  CONSTRAINT support_devices_context_object_chk CHECK (jsonb_typeof(last_context) = 'object'),
  CONSTRAINT support_devices_installation_uq UNIQUE (tenant_id, installation_hash)
);

CREATE TABLE IF NOT EXISTS support_cases (
  case_id varchar(64) PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  requested_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_support_user_id integer REFERENCES users(id) ON DELETE RESTRICT,
  device_id varchar(64) REFERENCES support_devices(device_id) ON DELETE RESTRICT,
  case_type varchar(24) NOT NULL,
  severity varchar(16) NOT NULL DEFAULT 'NORMAL',
  title varchar(160) NOT NULL,
  description text NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'OPEN',
  resolution_summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CONSTRAINT support_cases_type_chk CHECK (case_type IN ('INCIDENT','USAGE','INTEGRATION','FEATURE_REQUEST')),
  CONSTRAINT support_cases_severity_chk CHECK (severity IN ('NORMAL','HIGH','CRITICAL')),
  CONSTRAINT support_cases_status_chk CHECK (status IN ('OPEN','TRIAGED','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED'))
);

CREATE TABLE IF NOT EXISTS support_sessions (
  session_id varchar(64) PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  case_id varchar(64) NOT NULL REFERENCES support_cases(case_id) ON DELETE RESTRICT,
  device_id varchar(64) NOT NULL REFERENCES support_devices(device_id) ON DELETE RESTRICT,
  requested_by_support_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_by_user_id integer REFERENCES users(id) ON DELETE RESTRICT,
  mode varchar(16) NOT NULL,
  requested_capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  approved_capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  status varchar(32) NOT NULL DEFAULT 'AWAITING_CUSTOMER_APPROVAL',
  consent_version varchar(48),
  consented_at timestamptz,
  consent_expires_at timestamptz,
  screen_share_state varchar(24) NOT NULL DEFAULT 'OFF',
  revoked_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_sessions_mode_chk CHECK (mode IN ('OBSERVE','ASSIST','CONTROL')),
  CONSTRAINT support_sessions_status_chk CHECK (status IN ('AWAITING_CUSTOMER_APPROVAL','ACTIVE','REVOKED','EXPIRED','ENDED')),
  CONSTRAINT support_sessions_screen_chk CHECK (screen_share_state IN ('OFF','AWAITING_CLIENT','LIVE','ENDED')),
  CONSTRAINT support_sessions_requested_caps_chk CHECK (jsonb_typeof(requested_capabilities) = 'array'),
  CONSTRAINT support_sessions_approved_caps_chk CHECK (jsonb_typeof(approved_capabilities) = 'array')
);

CREATE TABLE IF NOT EXISTS support_actions (
  action_id varchar(64) PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  case_id varchar(64) NOT NULL REFERENCES support_cases(case_id) ON DELETE RESTRICT,
  session_id varchar(64) NOT NULL REFERENCES support_sessions(session_id) ON DELETE RESTRICT,
  device_id varchar(64) NOT NULL REFERENCES support_devices(device_id) ON DELETE RESTRICT,
  requested_by_support_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_by_user_id integer REFERENCES users(id) ON DELETE RESTRICT,
  action_type varchar(64) NOT NULL,
  risk_level varchar(16) NOT NULL,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(32) NOT NULL,
  idempotency_key varchar(128) NOT NULL,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_actions_risk_chk CHECK (risk_level IN ('READ_ONLY','LOW','MEDIUM','HIGH')),
  CONSTRAINT support_actions_status_chk CHECK (status IN ('AWAITING_CUSTOMER_APPROVAL','QUEUED','RUNNING','SUCCEEDED','FAILED','DENIED','CANCELLED','EXPIRED')),
  CONSTRAINT support_actions_parameters_object_chk CHECK (jsonb_typeof(parameters) = 'object'),
  CONSTRAINT support_actions_result_object_chk CHECK (jsonb_typeof(result) = 'object'),
  CONSTRAINT support_actions_idempotency_uq UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS support_signals (
  signal_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  session_id varchar(64) NOT NULL REFERENCES support_sessions(session_id) ON DELETE CASCADE,
  sender_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  signal_type varchar(24) NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT support_signals_type_chk CHECK (signal_type IN ('VIEWER_READY','OFFER','ANSWER','ICE','SCREEN_STARTED','SCREEN_STOPPED')),
  CONSTRAINT support_signals_payload_size_chk CHECK (octet_length(payload::text) <= 65536)
);

CREATE INDEX IF NOT EXISTS support_devices_tenant_seen_idx ON support_devices (tenant_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS support_cases_tenant_status_idx ON support_cases (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS support_cases_queue_idx ON support_cases (status, severity, created_at);
CREATE INDEX IF NOT EXISTS support_sessions_tenant_status_idx ON support_sessions (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS support_actions_device_queue_idx ON support_actions (device_id, status, requested_at) WHERE status IN ('QUEUED','RUNNING');
CREATE INDEX IF NOT EXISTS support_signals_session_cursor_idx ON support_signals (session_id, signal_id) WHERE expires_at > created_at;

COMMIT;


