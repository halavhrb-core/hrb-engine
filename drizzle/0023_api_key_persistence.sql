-- API-key persistence columns required by server/routers/apiKeys.ts.
-- Idempotent and additive: existing production rows are preserved.
-- HRB-owned keys remain hash-only; third-party replayable secrets remain encrypted.

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS provider varchar(64) DEFAULT 'hrb-internal' NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS environment varchar(16) DEFAULT 'production' NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rate_limit integer DEFAULT 1000 NOT NULL;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS encrypted_key text;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rotation_count integer DEFAULT 0 NOT NULL;

-- The persistent router writes this on create/rotate and uses it only as
-- non-secret metadata. Older rows cannot reconstruct the original prefix from a
-- one-way hash, so the column is intentionally nullable for backward compatibility.
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_prefix varchar(32);

CREATE UNIQUE INDEX IF NOT EXISTS api_keys_key_hash_uq ON api_keys (key_hash);
CREATE INDEX IF NOT EXISTS api_keys_tenant_active_idx ON api_keys (tenant_id, is_active);
