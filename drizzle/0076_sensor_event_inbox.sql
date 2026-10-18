BEGIN;

CREATE TABLE IF NOT EXISTS sensor_event_inbox (
  tenant_id varchar(64) NOT NULL,
  event_id uuid NOT NULL,
  device_id uuid NOT NULL REFERENCES tenant_devices(id) ON DELETE RESTRICT,
  branch_id integer NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  zone_id uuid,
  event_type varchar(32) NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  protocol varchar(16) NOT NULL,
  quality varchar(16) NOT NULL,
  value jsonb NOT NULL,
  unit varchar(32) NOT NULL,
  delayed boolean NOT NULL,
  payload_sha256 char(64) NOT NULL,
  publish_attempts integer NOT NULL DEFAULT 0,
  last_publish_attempt_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, event_id),
  CONSTRAINT sensor_event_inbox_digest_ck
    CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT sensor_event_inbox_event_type_ck
    CHECK (event_type IN ('TEMPERATURE','HUMIDITY','WEIGHT','POWER','MOTION','ACCESS','CONNECTIVITY')),
  CONSTRAINT sensor_event_inbox_protocol_ck
    CHECK (protocol IN ('MQTT','MODBUS','ONVIF','HTTP','EDGE')),
  CONSTRAINT sensor_event_inbox_quality_ck
    CHECK (quality IN ('GOOD','UNCERTAIN','BAD')),
  CONSTRAINT sensor_event_inbox_attempts_ck
    CHECK (publish_attempts >= 0),
  CONSTRAINT sensor_event_inbox_published_attempt_ck
    CHECK (published_at IS NULL OR publish_attempts > 0)
);

CREATE OR REPLACE FUNCTION enforce_sensor_event_device_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM tenant_devices d
    WHERE d.tenant_id = NEW.tenant_id
      AND d.id = NEW.device_id
      AND d.branch_id = NEW.branch_id
      AND d.archived_at IS NULL
      AND (NEW.zone_id IS NULL OR d.zone_id = NEW.zone_id)
  ) THEN
    RAISE EXCEPTION 'sensor event device must be active in the same tenant, site and optional zone'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sensor_event_device_scope_trg ON sensor_event_inbox;
CREATE TRIGGER sensor_event_device_scope_trg
BEFORE INSERT OR UPDATE OF tenant_id, device_id, branch_id, zone_id
ON sensor_event_inbox
FOR EACH ROW
EXECUTE FUNCTION enforce_sensor_event_device_scope();

CREATE INDEX IF NOT EXISTS sensor_event_inbox_pending_idx
  ON sensor_event_inbox(created_at, tenant_id, event_id)
  WHERE published_at IS NULL;

CREATE INDEX IF NOT EXISTS sensor_event_inbox_device_timeline_idx
  ON sensor_event_inbox(tenant_id, device_id, occurred_at DESC);

COMMIT;
