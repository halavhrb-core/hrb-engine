-- W07 sector guidance and first-task measurement.
-- Additive only: no external connector, publication, order, invoice or stock movement.
BEGIN;

CREATE TABLE IF NOT EXISTS tenant_sector_guidance_attempts (
  attempt_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  actor_open_id varchar(128) NOT NULL,
  guidance_id varchar(32) NOT NULL CHECK (guidance_id IN (
    'GROCERY_RETAIL','PARTS_WORKSHOP','EXISTING_ECOMMERCE'
  )),
  task_code varchar(64) NOT NULL CHECK (task_code IN (
    'GROCERY_SCAN_TO_REORDER','PARTS_SEARCH_TO_SERVICE_DRAFT','ECOMMERCE_PRODUCT_TO_VIDEO_DRAFT'
  )),
  idempotency_key varchar(128) NOT NULL,
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  state varchar(16) NOT NULL DEFAULT 'STARTED' CHECK (state IN (
    'STARTED','COMPLETED','ABANDONED'
  )),
  error_count integer NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  resume_count integer NOT NULL DEFAULT 0 CHECK (resume_count >= 0),
  last_error_code varchar(64),
  started_at timestamptz NOT NULL DEFAULT now(),
  last_resumed_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_sector_guidance_attempt_tenant_id_uq UNIQUE (tenant_id,attempt_id),
  CONSTRAINT tenant_sector_guidance_attempt_key_uq UNIQUE (tenant_id,idempotency_key),
  CONSTRAINT tenant_sector_guidance_completion_shape_ck CHECK (
    (state='COMPLETED' AND completed_at IS NOT NULL)
    OR (state<>'COMPLETED' AND completed_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS tenant_sector_guidance_attempt_actor_idx
  ON tenant_sector_guidance_attempts(tenant_id,actor_open_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS tenant_sector_guidance_events (
  event_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  attempt_id uuid NOT NULL,
  operation_key varchar(128) NOT NULL,
  event_type varchar(24) NOT NULL CHECK (event_type IN (
    'ATTEMPT_STARTED','ATTEMPT_RESUMED','ERROR_RECORDED','ATTEMPT_COMPLETED'
  )),
  error_code varchar(64),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_sector_guidance_event_attempt_fk FOREIGN KEY (tenant_id,attempt_id)
    REFERENCES tenant_sector_guidance_attempts(tenant_id,attempt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT tenant_sector_guidance_event_operation_uq UNIQUE (tenant_id,attempt_id,operation_key)
);

CREATE INDEX IF NOT EXISTS tenant_sector_guidance_event_readback_idx
  ON tenant_sector_guidance_events(tenant_id,attempt_id,created_at,event_id);

CREATE OR REPLACE FUNCTION prevent_tenant_sector_guidance_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'TENANT_SECTOR_GUIDANCE_EVENTS_ARE_APPEND_ONLY';
END;
$$;

DROP TRIGGER IF EXISTS tenant_sector_guidance_events_immutable ON tenant_sector_guidance_events;
CREATE TRIGGER tenant_sector_guidance_events_immutable
BEFORE UPDATE OR DELETE ON tenant_sector_guidance_events
FOR EACH ROW EXECUTE FUNCTION prevent_tenant_sector_guidance_event_mutation();

COMMIT;
