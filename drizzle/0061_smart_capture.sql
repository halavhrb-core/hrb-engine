BEGIN;

CREATE TABLE IF NOT EXISTS smart_capture_sessions (
  session_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  site_ref varchar(160),
  title varchar(200) NOT NULL,
  target_type varchar(32) NOT NULL CHECK (
    target_type IN (
      'factory',
      'warehouse',
      'store',
      'office',
      'farm',
      'site',
      'other'
    )
  ),
  status varchar(32) NOT NULL DEFAULT 'IN_PROGRESS' CHECK (
    status IN (
      'IN_PROGRESS',
      'READY_FOR_ANALYSIS',
      'ANALYZING',
      'COMPLETED',
      'ANALYSIS_FAILED'
    )
  ),
  capture_plan jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(capture_plan) = 'array'),

  required_count smallint NOT NULL CHECK (required_count > 0),
  completed_count smallint NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  completion_percent numeric(5,2) NOT NULL DEFAULT 0
    CHECK (completion_percent BETWEEN 0 AND 100),

  analysis jsonb,
  analysis_summary text,
  analysis_confidence numeric(5,4)
    CHECK (
      analysis_confidence IS NULL OR
      analysis_confidence BETWEEN 0 AND 1
    ),

  created_by_user_id integer,
  analyzed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT smart_capture_sessions_tenant_session_uq
    UNIQUE (tenant_id, session_id)
);

CREATE INDEX IF NOT EXISTS smart_capture_sessions_tenant_idx
  ON smart_capture_sessions(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS smart_capture_items (
  capture_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  session_id uuid NOT NULL,

  slot_key varchar(64) NOT NULL,
  sequence_no smallint NOT NULL,
  label_ar varchar(200) NOT NULL,
  instruction_ar varchar(700) NOT NULL,
  required boolean NOT NULL DEFAULT true,

  status varchar(24) NOT NULL DEFAULT 'PENDING' CHECK (
    status IN (
      'PENDING',
      'UPLOAD_PENDING',
      'CAPTURED'
    )
  ),

  storage_key varchar(500),
  content_type varchar(100),
  declared_size_bytes integer
    CHECK (
      declared_size_bytes IS NULL OR
      declared_size_bytes BETWEEN 1 AND 8388608
    ),
  stored_size_bytes integer,

  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT smart_capture_items_slot_uq
    UNIQUE (tenant_id, session_id, slot_key),

  CONSTRAINT smart_capture_items_session_fk
    FOREIGN KEY (tenant_id, session_id)
    REFERENCES smart_capture_sessions(tenant_id, session_id)
    ON DELETE CASCADE,

  CONSTRAINT smart_capture_storage_key_ck CHECK (
    storage_key IS NULL OR (
      storage_key NOT LIKE '%..%' AND
      storage_key !~* '(https?://|data:|base64|rtsp://)'
    )
  )
);

CREATE INDEX IF NOT EXISTS smart_capture_items_session_idx
  ON smart_capture_items(
    tenant_id,
    session_id,
    sequence_no
  );

COMMIT;
