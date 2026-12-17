BEGIN;

CREATE TABLE IF NOT EXISTS site_live_recordings (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  link_id uuid NOT NULL,
  branch_id integer NOT NULL,
  recorded_by integer NOT NULL,
  storage_key varchar(500) NOT NULL,
  content_type varchar(100) NOT NULL CHECK (
    content_type ~* '^video/(webm|mp4)(;codecs=[a-z0-9._,-]+)?$'
  ),
  declared_size_bytes bigint NOT NULL CHECK (
    declared_size_bytes BETWEEN 1 AND 536870912
  ),
  duration_seconds integer NOT NULL CHECK (
    duration_seconds BETWEEN 1 AND 900
  ),
  retention_days smallint NOT NULL CHECK (
    retention_days BETWEEN 1 AND 30
  ),
  status varchar(20) NOT NULL DEFAULT 'UPLOADING' CHECK (
    status IN ('UPLOADING','AVAILABLE','DELETING','DELETE_FAILED','DELETED')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  retention_expires_at timestamptz NOT NULL,
  deleted_at timestamptz,

  CONSTRAINT site_live_recordings_link_fk
    FOREIGN KEY (tenant_id, link_id)
    REFERENCES site_live_links(tenant_id, id)
    ON DELETE CASCADE,

  CONSTRAINT site_live_recordings_branch_fk
    FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id),

  CONSTRAINT site_live_recordings_tenant_key_ck CHECK (
    storage_key LIKE 'tenants/' || tenant_id || '/site-recordings/%'
    AND storage_key NOT LIKE '%..%'
    AND storage_key !~* '(https?://|data:|base64|rtsp://)'
  ),

  CONSTRAINT site_live_recordings_lifecycle_ck CHECK (
    (status = 'UPLOADING' AND verified_at IS NULL AND deleted_at IS NULL)
    OR (status IN ('AVAILABLE','DELETING','DELETE_FAILED')
        AND verified_at IS NOT NULL AND deleted_at IS NULL)
    OR (status = 'DELETED' AND verified_at IS NOT NULL AND deleted_at IS NOT NULL)
  ),

  CONSTRAINT site_live_recordings_expiry_ck CHECK (
    retention_expires_at > created_at
  ),

  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS site_live_recordings_list_idx
  ON site_live_recordings(
    tenant_id,
    recorded_by,
    link_id,
    status,
    retention_expires_at DESC
  );

CREATE INDEX IF NOT EXISTS site_live_recordings_retention_idx
  ON site_live_recordings(tenant_id, status, retention_expires_at)
  WHERE status IN ('AVAILABLE','DELETE_FAILED');

COMMIT;
