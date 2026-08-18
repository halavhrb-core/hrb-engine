-- Gives api_keys the columns needed to hold what server/routers/apiKeys.ts keeps
-- in process memory today.
--
-- The router's own comment says it: "In-memory store (يُستبدل بـ PostgreSQL)". The
-- replacement never happened, and the consequences are not cosmetic:
--
--   * every integration key is lost on restart, and never shared between server
--     instances, so a key created on one instance does not exist on another;
--   * `rotate` replaces the hash in memory only — the caller is handed a new key
--     and the server forgets it, leaving the caller holding a key nothing accepts;
--   * `disable` revokes a key on one instance while the other instances keep
--     honouring it, so revoking a leaked key does not actually revoke it;
--   * the audit array is spliced at 1000 entries, i.e. an audit log that erases its
--     own oldest evidence, which PDPL accountability does not allow.
--
-- The table already carries name, key_hash, key_hint, scopes, is_active,
-- expires_at, last_used_at and created_by. Six columns are missing, added here.
--
-- Two deliberate choices:
--   * `key_hash` stays a hash. A hash cannot be turned back into a key, so a
--     database disclosure does not hand over usable credentials.
--   * `encrypted_key` holds only third-party provider secrets, AES-256-GCM with the
--     iv:tag:ciphertext layout the router already writes, because those must be
--     replayable to call the provider. HRB's own keys are never stored recoverably.
--
-- Idempotent: IF NOT EXISTS throughout.

-- Both API-key routers persist and display a short non-secret prefix. Legacy rows
-- predate that contract, so they receive a harmless placeholder until rotated.
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_prefix varchar(12) DEFAULT 'legacy' NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS provider varchar(64) DEFAULT 'hrb-internal' NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS environment varchar(16) DEFAULT 'production' NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rate_limit integer DEFAULT 1000 NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS encrypted_key text;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rotation_count integer DEFAULT 0 NOT NULL;

-- Authentication looks a key up by its hash on every API call, so the lookup must
-- not scan the table. Unique because two keys may not share a hash: were that
-- allowed, one tenant's key could authenticate as another's.
CREATE UNIQUE INDEX IF NOT EXISTS api_keys_key_hash_uq ON api_keys (key_hash);

-- The list screen reads active keys for one tenant.
CREATE INDEX IF NOT EXISTS api_keys_tenant_active_idx ON api_keys (tenant_id, is_active);
