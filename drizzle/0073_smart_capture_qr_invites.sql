BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS smart_capture_sessions_tenant_session_uq
  ON smart_capture_sessions(tenant_id, session_id);

CREATE TABLE IF NOT EXISTS smart_capture_invites (
  invite_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  session_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  issued_by_user_id integer NOT NULL,
  redeemed_at timestamptz,
  redeemed_by_user_id integer,
  revoked_at timestamptz,
  revoked_by_user_id integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT smart_capture_invites_tenant_session_fk
    FOREIGN KEY (tenant_id, session_id)
    REFERENCES smart_capture_sessions(tenant_id, session_id)
    ON DELETE CASCADE,
  CONSTRAINT smart_capture_invites_expiry_ck
    CHECK (expires_at > created_at),
  CONSTRAINT smart_capture_invites_redeemed_actor_ck
    CHECK (redeemed_at IS NULL OR redeemed_by_user_id IS NOT NULL),
  CONSTRAINT smart_capture_invites_revoked_actor_ck
    CHECK (revoked_at IS NULL OR revoked_by_user_id IS NOT NULL),
  CONSTRAINT smart_capture_invites_terminal_state_ck
    CHECK (NOT (redeemed_at IS NOT NULL AND revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS smart_capture_invites_tenant_session_idx
  ON smart_capture_invites(tenant_id, session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS smart_capture_invites_active_expiry_idx
  ON smart_capture_invites(expires_at)
  WHERE redeemed_at IS NULL AND revoked_at IS NULL;

COMMIT;
