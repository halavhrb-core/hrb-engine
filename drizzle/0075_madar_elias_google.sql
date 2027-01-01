-- Additive, Madar platform owners only. Never copy session credentials here.
BEGIN;
CREATE TABLE IF NOT EXISTS madar_owner_google_links (
  owner_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version uuid,
  sealed_grant text,
  pending_digest char(64),
  pending_until timestamptz,
  changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((version IS NULL) = (sealed_grant IS NULL)),
  CHECK ((pending_digest IS NULL) = (pending_until IS NULL)),
  CHECK (pending_digest IS NULL OR pending_digest ~ '^[0-9a-f]{64}$'),
  CHECK (sealed_grant IS NULL OR sealed_grant LIKE 'v1:%')
);
COMMIT;
