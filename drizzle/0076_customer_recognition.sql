-- Local establishment recognition. Identifiers are stored as hashes only.
-- This migration does not enable Wathq or any government lookup.

CREATE TABLE IF NOT EXISTS customer_recognitions (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  identifier_kind varchar(32) NOT NULL,
  identifier_hash char(64) NOT NULL,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_recognitions_kind_chk CHECK (identifier_kind IN ('NATIONAL_ID', 'UNIFIED_REGISTRATION', 'COMMERCIAL_REGISTRATION')),
  CONSTRAINT customer_recognitions_tenant_hash_uq UNIQUE (tenant_id, identifier_hash)
);

CREATE TABLE IF NOT EXISTS establishment_summaries (
  recognition_id uuid PRIMARY KEY REFERENCES customer_recognitions(id),
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  legal_name varchar(255) NOT NULL,
  sector varchar(120) NOT NULL,
  city varchar(120) NOT NULL,
  source varchar(16) NOT NULL DEFAULT 'MANUAL',
  government_verified boolean NOT NULL DEFAULT false,
  updated_by integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT establishment_summaries_source_chk CHECK (source = 'MANUAL'),
  CONSTRAINT establishment_summaries_unverified_chk CHECK (government_verified = false)
);

CREATE TABLE IF NOT EXISTS establishment_activities (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  recognition_id uuid NOT NULL REFERENCES customer_recognitions(id),
  name varchar(180) NOT NULL,
  source varchar(16) NOT NULL,
  note varchar(500),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT establishment_activities_source_chk CHECK (source IN ('DISCLOSURE', 'MANUAL')),
  CONSTRAINT establishment_activities_name_uq UNIQUE (tenant_id, recognition_id, name)
);

CREATE INDEX IF NOT EXISTS customer_recognitions_tenant_idx ON customer_recognitions (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS establishment_activities_recognition_idx ON establishment_activities (tenant_id, recognition_id, created_at);
