BEGIN;

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id BIGSERIAL PRIMARY KEY,
  user_open_id VARCHAR(256) NOT NULL UNIQUE,
  tenant_id VARCHAR(64) NOT NULL,
  tenant_role VARCHAR(64) NOT NULL DEFAULT 'member',
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tenant_id <> '' AND lower(tenant_id) <> 'default' AND tenant_id <> '1')
);

CREATE INDEX IF NOT EXISTS tenant_memberships_tenant_status_idx
  ON tenant_memberships (tenant_id, status);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  user_id INTEGER NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  sector VARCHAR(50),
  role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  provider VARCHAR(30),
  model VARCHAR(80),
  tokens_used INTEGER,
  correlation_id VARCHAR(32) NOT NULL,
  external_processing_consent_at TIMESTAMPTZ,
  created_at BIGINT NOT NULL
);

ALTER TABLE IF EXISTS chat_sessions
  ADD COLUMN IF NOT EXISTS external_processing_consent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS chat_sessions_tenant_user_session_idx
  ON chat_sessions (tenant_id, user_id, session_id, created_at);

CREATE TABLE IF NOT EXISTS voice_recordings (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  user_id INTEGER NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  storage_key VARCHAR(500) NOT NULL UNIQUE,
  duration_ms INTEGER,
  mime_type VARCHAR(50) NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 16777216),
  transcript TEXT,
  transcript_lang VARCHAR(10),
  status VARCHAR(30) NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading', 'uploaded', 'transcribing', 'completed', 'failed')),
  correlation_id VARCHAR(32) NOT NULL UNIQUE,
  error_detail VARCHAR(64),
  recording_consent_at TIMESTAMPTZ NOT NULL,
  external_processing_consent_at TIMESTAMPTZ,
  created_at BIGINT NOT NULL
);

ALTER TABLE IF EXISTS voice_recordings
  ADD COLUMN IF NOT EXISTS recording_consent_at TIMESTAMPTZ;
ALTER TABLE IF EXISTS voice_recordings
  ADD COLUMN IF NOT EXISTS external_processing_consent_at TIMESTAMPTZ;
ALTER TABLE IF EXISTS voice_recordings
  ADD COLUMN IF NOT EXISTS error_detail VARCHAR(64);

CREATE INDEX IF NOT EXISTS voice_recordings_tenant_user_session_idx
  ON voice_recordings (tenant_id, user_id, session_id, created_at);

COMMIT;
