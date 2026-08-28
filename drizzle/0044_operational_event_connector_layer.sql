-- 0044_operational_event_connector_layer.sql
-- Operational source event layer: metadata-only, read-only, tenant-confined.

CREATE TABLE IF NOT EXISTS operational_source_profiles (
  profile_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  connection_id uuid NOT NULL,
  source_kind varchar(32) NOT NULL CHECK (source_kind IN ('POS','CAMERA','SENSOR','ERP','LOCAL_AGENT','SIGNED_BATCH')),
  display_name varchar(160) NOT NULL,
  state varchar(24) NOT NULL DEFAULT 'UNCONFIGURED' CHECK (state IN ('UNCONFIGURED','PENDING_APPROVAL','ACTIVE','DISABLED','REVOKED')),
  permitted_domains jsonb NOT NULL DEFAULT '[]'::jsonb,
  retention_days integer NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 90),
  created_by integer NOT NULL,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operational_source_profiles_tenant_profile_uq UNIQUE (tenant_id, profile_id),
  CONSTRAINT operational_source_profiles_source_uq UNIQUE (tenant_id, connection_id, source_kind),
  CONSTRAINT operational_source_profiles_connection_fk FOREIGN KEY (tenant_id, connection_id)
    REFERENCES source_mirror_connections(tenant_id, connection_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS operational_observed_events (
  event_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  profile_id uuid NOT NULL,
  external_event_id varchar(190) NOT NULL,
  event_kind varchar(48) NOT NULL CHECK (event_kind IN ('POS_RECEIPT','VEHICLE_CLASS_OBSERVED','VEHICLE_TOKEN_OBSERVED','SENSOR_READING','DELIVERY_ARRIVAL','INVOICE_PRESENTED')),
  occurred_at timestamptz NOT NULL,
  branch_ref varchar(96) NOT NULL,
  vehicle_token varchar(96),
  evidence_hash char(64) NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_by integer,
  CONSTRAINT operational_observed_events_profile_fk FOREIGN KEY (tenant_id, profile_id)
    REFERENCES operational_source_profiles(tenant_id, profile_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT operational_observed_events_idempotency_uq UNIQUE (tenant_id, profile_id, external_event_id),
  CONSTRAINT operational_observed_events_evidence_uq UNIQUE (tenant_id, profile_id, evidence_hash),
  CONSTRAINT operational_observed_events_payload_no_media_ck CHECK (
    NOT (payload ? 'image') AND NOT (payload ? 'video') AND NOT (payload ? 'audio')
    AND NOT (payload ? 'imageUrl') AND NOT (payload ? 'videoUrl') AND NOT (payload ? 'base64')
    AND NOT (payload ? 'plateNumber') AND NOT (payload ? 'face') AND NOT (payload ? 'biometric')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS operational_observed_events_tenant_event_uq ON operational_observed_events(tenant_id, event_id);

CREATE TABLE IF NOT EXISTS operational_event_correlations (
  correlation_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  event_id uuid NOT NULL,
  document_type varchar(32) NOT NULL CHECK (document_type IN ('INVOICE','POS_RECEIPT','DELIVERY_NOTE')),
  document_ref varchar(128) NOT NULL,
  correlation_state varchar(32) NOT NULL DEFAULT 'REVIEW_REQUIRED' CHECK (correlation_state IN ('REVIEW_REQUIRED','CONFIRMED','REJECTED','REVOKED')),
  reason_code varchar(64) NOT NULL,
  occurred_delta_seconds integer NOT NULL CHECK (occurred_delta_seconds BETWEEN 0 AND 900),
  reviewed_by integer,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operational_event_correlations_event_fk FOREIGN KEY (tenant_id, event_id)
    REFERENCES operational_observed_events(tenant_id, event_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT operational_event_correlations_unique_evidence UNIQUE (tenant_id, event_id, document_type, document_ref)
);

CREATE TABLE IF NOT EXISTS operational_event_audit_log (
  audit_id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  profile_id uuid,
  event_id uuid,
  correlation_id uuid,
  action varchar(64) NOT NULL,
  actor_id integer,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS operational_source_profiles_tenant_state_idx ON operational_source_profiles(tenant_id, state);
CREATE INDEX IF NOT EXISTS operational_observed_events_tenant_time_idx ON operational_observed_events(tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS operational_event_correlations_tenant_state_idx ON operational_event_correlations(tenant_id, correlation_state, created_at DESC);

-- No DELETE policy: disable/revoke sources and correlations by state; preserve audit evidence.
