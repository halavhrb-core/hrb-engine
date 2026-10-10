BEGIN;

CREATE TABLE IF NOT EXISTS native_mobile_devices (
  id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  user_id integer NOT NULL,
  platform varchar(16) NOT NULL,
  app_id varchar(160) NOT NULL,
  push_token text NOT NULL,
  app_version varchar(64),
  build_number varchar(64),
  enabled boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT native_mobile_devices_platform_ck
    CHECK (platform IN ('ios')),
  CONSTRAINT native_mobile_devices_app_token_uq
    UNIQUE (app_id, push_token)
);

CREATE INDEX IF NOT EXISTS native_mobile_devices_tenant_user_idx
  ON native_mobile_devices(tenant_id, user_id, enabled, last_seen_at DESC);

COMMIT;
