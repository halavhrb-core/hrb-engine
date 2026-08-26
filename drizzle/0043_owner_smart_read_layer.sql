BEGIN;

-- PostgreSQL requires every composite foreign-key target to be uniquely indexed.
-- The source mirror is otherwise identified by its UUID primary key, but the
-- tenant-qualified index makes tenant/source binding explicit and enforceable.
CREATE UNIQUE INDEX IF NOT EXISTS source_mirror_connections_tenant_connection_uq
  ON source_mirror_connections (tenant_id, connection_id);

CREATE TABLE IF NOT EXISTS owner_source_handoffs (
  handoff_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  connection_id uuid NOT NULL,
  short_code varchar(32) NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  requested_domains jsonb NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'ACTIVE',
  policy_reference varchar(128) NOT NULL DEFAULT 'HRB_OWNER_SMART_READ_V1',
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  consumed_by integer,
  revoked_at timestamptz,
  revoked_by integer,
  issued_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT owner_source_handoffs_domains_ck
    CHECK (jsonb_typeof(requested_domains) = 'array' AND jsonb_array_length(requested_domains) > 0),
  CONSTRAINT owner_source_handoffs_status_ck
    CHECK (status IN ('ACTIVE', 'CONSUMED', 'EXPIRED', 'REVOKED')),
  CONSTRAINT owner_source_handoffs_tenant_connection_fk
    FOREIGN KEY (tenant_id, connection_id)
    REFERENCES source_mirror_connections (tenant_id, connection_id)
    ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS owner_source_handoffs_short_code_uq
  ON owner_source_handoffs (short_code);
CREATE UNIQUE INDEX IF NOT EXISTS owner_source_handoffs_tenant_handoff_uq
  ON owner_source_handoffs (tenant_id, handoff_id);
CREATE INDEX IF NOT EXISTS owner_source_handoffs_tenant_state_idx
  ON owner_source_handoffs (tenant_id, status, expires_at DESC);

CREATE TABLE IF NOT EXISTS owner_source_handoff_events (
  id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  handoff_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  action varchar(64) NOT NULL,
  actor_id integer,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT owner_source_handoff_events_tenant_handoff_fk
    FOREIGN KEY (tenant_id, handoff_id)
    REFERENCES owner_source_handoffs (tenant_id, handoff_id)
    ON DELETE RESTRICT,
  CONSTRAINT owner_source_handoff_events_tenant_connection_fk
    FOREIGN KEY (tenant_id, connection_id)
    REFERENCES source_mirror_connections (tenant_id, connection_id)
    ON DELETE RESTRICT,
  CONSTRAINT owner_source_handoff_events_action_ck
    CHECK (action IN ('ISSUED', 'VIEWED', 'CONNECTOR_NOT_CONFIGURED', 'CONSUMED', 'REVOKED', 'EXPIRED'))
);
CREATE INDEX IF NOT EXISTS owner_source_handoff_events_tenant_idx
  ON owner_source_handoff_events (tenant_id, handoff_id, created_at DESC);

COMMIT;
