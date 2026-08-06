BEGIN;

CREATE TABLE IF NOT EXISTS tenant_registrations (
  tenant_id varchar(64) PRIMARY KEY,
  legal_name text NOT NULL,
  commercial_registration_hash varchar(128),
  verification_status varchar(24) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFYING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  verified_at timestamptz,
  verified_by varchar(128),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  tenant_id varchar(64) PRIMARY KEY,
  plan_code varchar(64) NOT NULL DEFAULT 'FULL_PLATFORM_TRIAL',
  status varchar(24) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED', 'EXPIRED')),
  trial_start timestamptz,
  trial_end timestamptz,
  activated_at timestamptz,
  suspended_at timestamptz,
  auto_renew boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_data_admissions (
  tenant_id varchar(64) PRIMARY KEY,
  status varchar(24) NOT NULL DEFAULT 'LOCKED'
    CHECK (status IN ('LOCKED', 'VERIFYING', 'APPROVED', 'SUSPENDED', 'REVOKED')),
  isolation_revision varchar(64),
  privacy_notice_version varchar(64),
  dpa_version varchar(64),
  retention_policy_version varchar(64),
  incident_response_version varchar(64),
  data_residency_reviewed boolean NOT NULL DEFAULT false,
  cross_border_processing boolean NOT NULL DEFAULT false,
  voice_enabled boolean NOT NULL DEFAULT false,
  location_enabled boolean NOT NULL DEFAULT false,
  ai_external_enabled boolean NOT NULL DEFAULT false,
  approved_by varchar(128),
  approved_at timestamptz,
  revoked_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consent_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  user_id integer NOT NULL,
  purpose varchar(64) NOT NULL
    CHECK (purpose IN ('ai_external_processing', 'voice_recording', 'voice_external_processing', 'precise_location')),
  policy_version varchar(64) NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('GRANTED', 'REVOKED')),
  source varchar(32) NOT NULL DEFAULT 'web',
  correlation_id varchar(64),
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tenant_subscriptions_status_idx
  ON tenant_subscriptions (status, trial_end);
CREATE INDEX IF NOT EXISTS legal_data_admissions_status_idx
  ON legal_data_admissions (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS consent_events_subject_idx
  ON consent_events (tenant_id, user_id, purpose, created_at DESC);

COMMIT;
