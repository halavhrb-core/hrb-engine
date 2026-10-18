BEGIN;

CREATE TABLE IF NOT EXISTS smart_capture_upload_sessions (
  upload_session_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  capture_session_id uuid NOT NULL,
  zone_id uuid NOT NULL,
  task_id uuid NOT NULL,
  created_by_user_id integer NOT NULL,
  provider_upload_id text NOT NULL,
  storage_key varchar(500) NOT NULL,
  content_type varchar(100) NOT NULL,
  declared_size_bytes integer NOT NULL CHECK (
    declared_size_bytes BETWEEN 1 AND 8388608
  ),
  part_size_bytes integer NOT NULL CHECK (
    part_size_bytes BETWEEN 5242880 AND 67108864
  ),
  total_parts smallint NOT NULL CHECK (total_parts BETWEEN 1 AND 10000),
  status varchar(24) NOT NULL DEFAULT 'CREATED' CHECK (
    status IN (
      'CREATED',
      'UPLOADING',
      'FINALIZING',
      'COMPLETED',
      'ABORTING',
      'ABORTED',
      'EXPIRED'
    )
  ),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  aborted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT smart_capture_upload_sessions_session_fk
    FOREIGN KEY (tenant_id, capture_session_id)
    REFERENCES smart_capture_sessions(tenant_id, session_id)
    ON DELETE CASCADE,

  CONSTRAINT smart_capture_upload_sessions_lifecycle_ck CHECK (
    (status = 'COMPLETED' AND completed_at IS NOT NULL AND aborted_at IS NULL)
    OR (status IN ('ABORTED', 'EXPIRED') AND completed_at IS NULL)
    OR (status IN ('CREATED', 'UPLOADING', 'FINALIZING', 'ABORTING')
        AND completed_at IS NULL AND aborted_at IS NULL)
  ),

  CONSTRAINT smart_capture_upload_sessions_expiry_ck CHECK (
    expires_at > created_at
  ),

  CONSTRAINT smart_capture_upload_sessions_tenant_key_ck CHECK (
    storage_key LIKE 'tenants/' || tenant_id || '/smart-capture/%'
    AND storage_key NOT LIKE '%..%'
    AND storage_key !~* '(https?://|data:|base64|rtsp://)'
  )
);

CREATE INDEX IF NOT EXISTS smart_capture_upload_sessions_resume_idx
  ON smart_capture_upload_sessions(
    tenant_id,
    created_by_user_id,
    status,
    expires_at
  );

CREATE UNIQUE INDEX IF NOT EXISTS smart_capture_upload_sessions_active_task_uq
  ON smart_capture_upload_sessions(tenant_id, task_id)
  WHERE status IN ('CREATED', 'UPLOADING', 'FINALIZING', 'ABORTING');

COMMIT;
