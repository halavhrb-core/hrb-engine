-- ════════════════════════════════════════════════════════════════════════════
-- Session store and user lifecycle status
--
-- server/auth/sessions.ts is mounted in the live request path (_core/index.ts
-- mounts /api/auth, and _core/context.ts imports verifyAccessToken from it) and
-- implements the strongest security design in this codebase: refresh tokens are
-- stored only as SHA-256 hashes and never in plaintext, reuse of a revoked token
-- is treated as theft and invalidates every session for that user, each refresh
-- rotates the token, and after signature verification the session row and the
-- current user row are both re-read so that logout, revocation, tenant movement
-- and role or status changes all fail closed.
--
-- None of it could run. The module referenced a `sessions` table and an
-- `audit_logs` table that were never migrated, and a users.status column that
-- was never added — all three belong to the MySQL generation whose migrations
-- (0001_orange_gideon.sql, 0002_shiny_callisto.sql) cannot execute on
-- PostgreSQL. So the platform kept a mature session layer it could not use, and
-- fell back on the demo bypasses removed in a98dee3e.
--
-- This migration supplies what that module needs, on the applied PostgreSQL
-- generation. The audit destination is the deployed audit_trail table rather
-- than a new audit_logs table: audit_trail already carries tenant_id NOT NULL,
-- jsonb old_value/new_value and correlation_id, which is a better fit for PDPL
-- record-keeping than the flat legacy shape.
--
-- Evidence: release-evidence/MIGRATION_ENGINE_SPLIT.md,
-- release-evidence/AUTH_FORGERY_DEFECT.md.
-- ════════════════════════════════════════════════════════════════════════════

-- ── Session store ──
CREATE TABLE IF NOT EXISTS "sessions" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" integer NOT NULL,
  "tenant_id" varchar(64) DEFAULT 'default' NOT NULL,
  -- Only the one-way hash of the refresh token is ever stored. Both columns hold
  -- the same digest: refresh_token is kept for compatibility with the existing
  -- insert in createSession, refresh_token_hash is what lookups use.
  "refresh_token" varchar(128) NOT NULL,
  "refresh_token_hash" varchar(128) NOT NULL,
  "device_info" varchar(512),
  "ip_address" varchar(45),
  "expires_at" timestamp NOT NULL,
  "revoked" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "sessions_refresh_token_hash_unique" UNIQUE ("refresh_token_hash")
);

-- Session verification runs on every authenticated request, so the lookup path
-- is indexed. The partial index serves the common "active sessions for a user"
-- query without carrying revoked rows.
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx"
  ON "sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "sessions_active_idx"
  ON "sessions" ("user_id", "expires_at")
  WHERE "revoked" = false;
CREATE INDEX IF NOT EXISTS "sessions_tenant_id_idx"
  ON "sessions" ("tenant_id");

-- A session cannot outlive its user.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sessions_user_id_users_id_fk'
  ) THEN
    ALTER TABLE "sessions"
      ADD CONSTRAINT "sessions_user_id_users_id_fk"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
  END IF;
END $$;

-- ── User lifecycle status ──
-- verifyAccessToken and createSession both require status = 'active'. Existing
-- rows are backfilled to 'active' so no one is locked out by this migration,
-- and the check constraint keeps the vocabulary closed.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "status" varchar(32) DEFAULT 'active' NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_status_check"
      CHECK ("status" IN ('active', 'suspended', 'disabled', 'pending'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "users_status_idx" ON "users" ("status");
