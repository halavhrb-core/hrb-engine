-- 0025: Owner real-data admission + server-side onboarding drafts
--
-- Canonical adaptation of hrb-owner-admission-p0.
-- The reference package used UUID tenant/user identifiers and separate session/audit
-- tables. HRB's deployed contract uses varchar(64) tenant keys, integer users,
-- the existing signed session store, and audit_trail. This migration therefore
-- adds only the missing owner-admission and draft persistence objects.
--
-- Additive and idempotent: no DROP, no rewrite of existing business data.

BEGIN;

CREATE TABLE IF NOT EXISTS owner_data_admissions (
  admission_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     varchar(64) NOT NULL,
  granted_by    integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  granted_to    integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purposes      text[] NOT NULL,
  legal_basis   text NOT NULL,
  version       integer NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT NOW(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  revoked_by    integer REFERENCES users(id) ON DELETE RESTRICT,
  revoke_reason text,
  CONSTRAINT owner_data_admissions_expiry_ck CHECK (expires_at > created_at),
  CONSTRAINT owner_data_admissions_purposes_ck CHECK (cardinality(purposes) > 0),
  CONSTRAINT owner_data_admissions_version_ck CHECK (version > 0)
);

CREATE INDEX IF NOT EXISTS owner_data_admissions_active_idx
  ON owner_data_admissions (tenant_id, granted_to, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS owner_onboarding_drafts (
  draft_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     varchar(64) NOT NULL,
  actor_id      integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  section_key   varchar(64) NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  version       integer NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT NOW(),
  updated_at    timestamptz NOT NULL DEFAULT NOW(),
  submitted_at  timestamptz,
  CONSTRAINT owner_onboarding_drafts_version_ck CHECK (version > 0),
  CONSTRAINT owner_onboarding_drafts_actor_section_uq
    UNIQUE (tenant_id, actor_id, section_key)
);

CREATE INDEX IF NOT EXISTS owner_onboarding_drafts_actor_idx
  ON owner_onboarding_drafts (tenant_id, actor_id, updated_at DESC);

COMMIT;
