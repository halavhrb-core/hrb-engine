-- Project Sync / Knowledge Sync foundation
-- Additive only. No DROP/DELETE. PostgreSQL.
BEGIN;

CREATE TABLE IF NOT EXISTS "project_sync_sources" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "client_id" varchar(128) NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "source" varchar(64) NOT NULL,
  "source_id" varchar(256) NOT NULL,
  "source_url" text,
  "verification_status" varchar(32) NOT NULL DEFAULT 'unverified',
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_sync_sources_identity_uq"
  ON "project_sync_sources" ("tenant_id","client_id","project_id","source","source_id");

CREATE TABLE IF NOT EXISTS "project_sync_items" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "client_id" varchar(128) NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "source" varchar(64) NOT NULL,
  "source_id" varchar(256) NOT NULL,
  "event_id" varchar(128) NOT NULL,
  "content_type" varchar(128) NOT NULL,
  "file_id" varchar(256),
  "file_hash" varchar(64),
  "storage_url" text,
  "content_metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "verification_status" varchar(32) NOT NULL DEFAULT 'unverified',
  "sync_status" varchar(32) NOT NULL DEFAULT 'pending',
  "version" integer NOT NULL DEFAULT 1,
  "attempt_count" integer NOT NULL DEFAULT 0,
  "last_error" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_sync_items_event_uq"
  ON "project_sync_items" ("tenant_id","event_id");
CREATE UNIQUE INDEX IF NOT EXISTS "project_sync_items_source_uq"
  ON "project_sync_items" ("tenant_id","client_id","project_id","source","source_id");
CREATE INDEX IF NOT EXISTS "project_sync_items_hash_idx"
  ON "project_sync_items" ("tenant_id","project_id","file_hash");

CREATE TABLE IF NOT EXISTS "project_sync_audit" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "event_id" varchar(128) NOT NULL,
  "client_id" varchar(128) NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "source" varchar(64) NOT NULL,
  "action" varchar(64) NOT NULL,
  "outcome" varchar(32) NOT NULL,
  "correlation_id" varchar(128),
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "project_sync_audit_event_idx"
  ON "project_sync_audit" ("tenant_id","event_id","created_at");

COMMIT;
