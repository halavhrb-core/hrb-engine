-- HRB ENGINE canonical PostgreSQL reconciliation
-- Target: HRB705 PostgreSQL only
-- Properties: idempotent, additive, no DROP, no DELETE, preserves legacy columns/data

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- Canonical core
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "users" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "openid" varchar(64) NOT NULL,
  "name" text,
  "email" varchar(320),
  "loginmethod" varchar(64),
  "role" varchar(32) NOT NULL DEFAULT 'user',
  "createdat" timestamp NOT NULL DEFAULT now(),
  "updatedat" timestamp NOT NULL DEFAULT now(),
  "lastsignedin" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_openid_unique" ON "users" ("openid");

CREATE TABLE IF NOT EXISTS "vehicles" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "platenumber" varchar(20) NOT NULL,
  "model" varchar(100),
  "type" varchar(32) NOT NULL DEFAULT 'truck',
  "status" varchar(32) NOT NULL DEFAULT 'active',
  "year" integer,
  "mileage" integer DEFAULT 0,
  "fueltype" varchar(32) NOT NULL DEFAULT 'diesel',
  "createdat" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicles_platenumber_unique" ON "vehicles" ("platenumber");

CREATE TABLE IF NOT EXISTS "employees" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "name" varchar(100) NOT NULL,
  "phone" varchar(20),
  "role" varchar(32) NOT NULL DEFAULT 'driver',
  "status" varchar(32) NOT NULL DEFAULT 'active',
  "salary" numeric(10,2),
  "vehicleid" integer,
  "createdat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "customers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "name" varchar(100) NOT NULL,
  "phone" varchar(20),
  "email" varchar(320),
  "city" varchar(50),
  "type" varchar(32) NOT NULL DEFAULT 'company',
  "totalorders" integer DEFAULT 0,
  "createdat" timestamp NOT NULL DEFAULT now()
);

-- Existing HRB705 shipments is a legacy empty/minimal table. Reconcile in place so
-- old columns remain available while canonical callers receive the required schema.
CREATE TABLE IF NOT EXISTS "shipments" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "origin" varchar(100),
  "destination" varchar(100)
);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "trackingnumber" varchar(30);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "customerid" integer;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "vehicleid" integer;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "driverid" integer;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "weight" numeric(8,2);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "value" numeric(12,2);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "notes" text;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "createdat" timestamp;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "deliveredat" timestamp;
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "shipment_id" varchar(128);
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "created_at" timestamp;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='shipments' AND column_name='shipment_id'
  ) THEN
    EXECUTE 'UPDATE "shipments" SET "trackingnumber" = COALESCE("trackingnumber", NULLIF("shipment_id", ''''), ''LEGACY-'' || "id"::text) WHERE "trackingnumber" IS NULL';
  ELSE
    EXECUTE 'UPDATE "shipments" SET "trackingnumber" = COALESCE("trackingnumber", ''LEGACY-'' || "id"::text) WHERE "trackingnumber" IS NULL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='shipments' AND column_name='created_at'
  ) THEN
    EXECUTE 'UPDATE "shipments" SET "createdat" = COALESCE("createdat", "created_at", now()) WHERE "createdat" IS NULL';
  ELSE
    EXECUTE 'UPDATE "shipments" SET "createdat" = COALESCE("createdat", now()) WHERE "createdat" IS NULL';
  END IF;
END $$;
ALTER TABLE "shipments" ALTER COLUMN "trackingnumber" SET NOT NULL;
ALTER TABLE "shipments" ALTER COLUMN "createdat" SET DEFAULT now();
ALTER TABLE "shipments" ALTER COLUMN "createdat" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "shipments_trackingnumber_unique" ON "shipments" ("trackingnumber");

CREATE TABLE IF NOT EXISTS "trips" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "vehicleid" integer,
  "driverid" integer,
  "origin" varchar(100),
  "destination" varchar(100),
  "status" varchar(32) NOT NULL DEFAULT 'planned',
  "distancekm" numeric(8,2),
  "fuelcost" numeric(10,2),
  "startedat" timestamp,
  "completedat" timestamp,
  "createdat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "invoices" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "invoicenumber" varchar(30) NOT NULL,
  "customerid" integer,
  "shipmentid" integer,
  "amount" numeric(12,2) NOT NULL,
  "tax" numeric(10,2) DEFAULT 0,
  "status" varchar(32) NOT NULL DEFAULT 'draft',
  "duedate" timestamp,
  "paidat" timestamp,
  "createdat" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_invoicenumber_unique" ON "invoices" ("invoicenumber");

CREATE TABLE IF NOT EXISTS "spareparts" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "name" varchar(100) NOT NULL,
  "partnumber" varchar(30),
  "category" varchar(50),
  "quantity" integer DEFAULT 0,
  "unitprice" numeric(10,2),
  "minstock" integer DEFAULT 5,
  "createdat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "drivers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenantid" integer NOT NULL DEFAULT 1,
  "name" varchar(255) NOT NULL,
  "nationalid" varchar(20),
  "phone" varchar(20) NOT NULL,
  "email" varchar(255),
  "licensetype" varchar(50),
  "licensenumber" varchar(50),
  "driverstatus" varchar(32) NOT NULL DEFAULT 'available',
  "assignedvehicleid" integer,
  "createdat" timestamp NOT NULL DEFAULT now(),
  "updatedat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "dead_letter_queue" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenantid" varchar(64) NOT NULL DEFAULT 'default',
  "messageid" varchar(128) NOT NULL,
  "queue" varchar(128) NOT NULL,
  "payload" jsonb,
  "errormessage" text,
  "errorcode" varchar(64),
  "attemptcount" integer NOT NULL DEFAULT 0,
  "maxattempts" integer NOT NULL DEFAULT 3,
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "resolvedby" varchar(64),
  "resolvedat" timestamp,
  "updatedat" timestamp NOT NULL DEFAULT now(),
  "createdat" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "dead_letter_queue_messageid_unique" ON "dead_letter_queue" ("messageid");

CREATE TABLE IF NOT EXISTS "ilm_events" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenantid" varchar(64) NOT NULL DEFAULT 'default',
  "eventtype" varchar(128) NOT NULL,
  "entitytype" varchar(64) NOT NULL,
  "entityid" varchar(128) NOT NULL,
  "fromstate" varchar(64),
  "tostate" varchar(64) NOT NULL,
  "triggeredby" varchar(64) NOT NULL,
  "metadata" jsonb,
  "retentiondays" integer NOT NULL DEFAULT 2555,
  "expiresat" timestamp,
  "createdat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "sensitive_data_audit" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenantid" varchar(64) NOT NULL DEFAULT 'default',
  "fieldpath" varchar(256) NOT NULL,
  "classification" varchar(32) NOT NULL,
  "accessedby" varchar(64) NOT NULL,
  "accesstype" varchar(32) NOT NULL,
  "ipaddress" varchar(45),
  "purpose" text,
  "encryptionalgo" varchar(32) DEFAULT 'AES-256-GCM',
  "masked" boolean NOT NULL DEFAULT true,
  "createdat" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "system_contracts" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenantid" varchar(64) NOT NULL DEFAULT 'default',
  "contractid" varchar(128) NOT NULL,
  "provider" varchar(64) NOT NULL,
  "consumer" varchar(64) NOT NULL,
  "version" varchar(16) NOT NULL DEFAULT '1.0.0',
  "schemapath" varchar(512),
  "status" varchar(32) NOT NULL DEFAULT 'DRAFT',
  "lastvalidatedat" timestamp,
  "validationerrors" jsonb,
  "createdat" timestamp NOT NULL DEFAULT now(),
  "updatedat" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "system_contracts_contractid_unique" ON "system_contracts" ("contractid");

-- ─────────────────────────────────────────────────────────────────────────────
-- Accounting
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "accounts" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "code" varchar(20) NOT NULL,
  "name" varchar(120) NOT NULL,
  "type" varchar(30) NOT NULL,
  "category" varchar(60),
  "parent_id" integer,
  "balance" numeric(15,2) NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" bigint NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_tenant_code_uq" ON "accounts" ("tenant_id","code");

CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "entry_number" varchar(30) NOT NULL,
  "date" varchar(12) NOT NULL,
  "description" text NOT NULL,
  "reference" varchar(60),
  "type" varchar(30) NOT NULL DEFAULT 'manual',
  "status" varchar(20) NOT NULL DEFAULT 'draft',
  "total_debit" numeric(15,2) NOT NULL DEFAULT 0,
  "total_credit" numeric(15,2) NOT NULL DEFAULT 0,
  "created_by" varchar(64),
  "created_at" bigint NOT NULL,
  "posted_at" bigint
);
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_tenant_number_uq" ON "journal_entries" ("tenant_id","entry_number");

CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "entry_id" integer NOT NULL,
  "account_id" integer NOT NULL,
  "account_code" varchar(20) NOT NULL,
  "account_name" varchar(120) NOT NULL,
  "debit" numeric(15,2) NOT NULL DEFAULT 0,
  "credit" numeric(15,2) NOT NULL DEFAULT 0,
  "description" varchar(255),
  "created_at" bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS "journal_lines_entry_idx" ON "journal_lines" ("entry_id");

CREATE TABLE IF NOT EXISTS "expense_categories" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(80) NOT NULL,
  "type" varchar(30) NOT NULL,
  "account_code" varchar(20),
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS "expenses" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "category_id" integer NOT NULL,
  "category_name" varchar(80) NOT NULL,
  "type" varchar(30) NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "description" text NOT NULL,
  "date" varchar(12) NOT NULL,
  "reference" varchar(60),
  "vendor" varchar(120),
  "journal_entry_id" integer,
  "status" varchar(20) NOT NULL DEFAULT 'pending',
  "created_by" varchar(64),
  "created_at" bigint NOT NULL
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Identity and tenant isolation foundation
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "tenants" (
  "id" varchar(64) PRIMARY KEY DEFAULT 'default',
  "name" varchar(256) NOT NULL DEFAULT 'Default Tenant',
  "plan" varchar(32) NOT NULL DEFAULT 'starter',
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "oauth_providers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "provider" varchar(32) NOT NULL,
  "client_id" varchar(64) NOT NULL,
  "tenant_azure_id" varchar(64) NOT NULL,
  "redirect_uri" varchar(512) NOT NULL,
  "scopes" text NOT NULL DEFAULT 'openid profile email User.Read',
  "is_enabled" boolean NOT NULL DEFAULT false,
  "allow_personal_accounts" boolean NOT NULL DEFAULT false,
  "allow_org_accounts" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_providers_tenant_provider_uq" ON "oauth_providers" ("tenant_id","provider");

CREATE TABLE IF NOT EXISTS "identity_audit_events" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "actor_open_id" varchar(256) NOT NULL,
  "action" varchar(96) NOT NULL,
  "outcome" varchar(16) NOT NULL,
  "ip_address" varchar(45),
  "metadata" jsonb,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "audit_trail" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "actor_id" varchar(256),
  "action" varchar(128) NOT NULL,
  "entity_type" varchar(64),
  "entity_id" varchar(128),
  "old_value" jsonb,
  "new_value" jsonb,
  "ip_address" varchar(45),
  "correlation_id" varchar(64),
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "audit_trail_tenant_created_idx" ON "audit_trail" ("tenant_id","created_at");

-- ─────────────────────────────────────────────────────────────────────────────
-- AI and integrations (full schema expected by the current UI/API)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "ai_providers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "provider_type" varchar(32) NOT NULL,
  "display_name" varchar(200),
  "api_endpoint" varchar(512),
  "base_url" varchar(512),
  "model_name" varchar(128),
  "model_id" varchar(128),
  "api_key_hint" varchar(16),
  "api_key_encrypted" text,
  "connection_status" varchar(32) NOT NULL DEFAULT 'NOT_CONFIGURED',
  "last_test_status" varchar(32),
  "last_test_message" text,
  "last_tested_at" timestamp,
  "is_active" boolean NOT NULL DEFAULT false,
  "is_default" boolean NOT NULL DEFAULT false,
  "total_requests" bigint NOT NULL DEFAULT 0,
  "monthly_budget_sar" numeric(14,2) NOT NULL DEFAULT 0,
  "monthly_spent_sar" numeric(14,2) NOT NULL DEFAULT 0,
  "cost_per_1k_tokens" numeric(14,6) NOT NULL DEFAULT 0,
  "max_tokens" integer NOT NULL DEFAULT 4096,
  "temperature" numeric(4,3) NOT NULL DEFAULT 0.7,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ai_providers_tenant_idx" ON "ai_providers" ("tenant_id");

CREATE TABLE IF NOT EXISTS "ai_usage_log" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "provider_id" integer REFERENCES "ai_providers"("id") ON DELETE SET NULL,
  "model_id" varchar(128),
  "prompt_tokens" integer NOT NULL DEFAULT 0,
  "completion_tokens" integer NOT NULL DEFAULT 0,
  "total_tokens" integer NOT NULL DEFAULT 0,
  "latency_ms" integer,
  "cost_sar" numeric(14,6) NOT NULL DEFAULT 0,
  "status" varchar(32) NOT NULL DEFAULT 'success',
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ai_usage_tenant_created_idx" ON "ai_usage_log" ("tenant_id","created_at");

CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "key_hash" varchar(128) NOT NULL,
  "key_prefix" varchar(16) NOT NULL,
  "key_hint" varchar(16),
  "scopes" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "rate_limit" integer NOT NULL DEFAULT 1000,
  "is_active" boolean NOT NULL DEFAULT true,
  "last_used_at" timestamp,
  "expires_at" timestamp,
  "created_by" varchar(256),
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "api_keys_tenant_idx" ON "api_keys" ("tenant_id");

CREATE TABLE IF NOT EXISTS "integration_registry" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "integration_type" varchar(64) NOT NULL,
  "category" varchar(64),
  "status" varchar(32) NOT NULL DEFAULT 'NOT_CONFIGURED',
  "config" jsonb,
  "last_checked_at" timestamp,
  "last_check_result" varchar(32),
  "is_enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "integration_registry_tenant_idx" ON "integration_registry" ("tenant_id");

-- ─────────────────────────────────────────────────────────────────────────────
-- Warehouses, HR and projects
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "warehouses" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "location" varchar(256),
  "manager" varchar(128),
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "warehouse_id" integer REFERENCES "warehouses"("id") ON DELETE SET NULL,
  "sku" varchar(64),
  "name" varchar(256) NOT NULL,
  "category" varchar(64),
  "unit" varchar(32) NOT NULL DEFAULT 'piece',
  "quantity" numeric(12,3) NOT NULL DEFAULT 0,
  "min_quantity" numeric(12,3) NOT NULL DEFAULT 0,
  "unit_cost" numeric(14,2) NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "inventory_movements" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "item_id" integer NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
  "movement_type" varchar(16) NOT NULL DEFAULT 'in',
  "quantity" numeric(12,3) NOT NULL,
  "reference" varchar(128),
  "notes" text,
  "created_by" varchar(256),
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "leave_requests" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "employee_id" integer REFERENCES "employees"("id") ON DELETE CASCADE,
  "leave_type" varchar(32) NOT NULL DEFAULT 'annual',
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "days" integer NOT NULL DEFAULT 1,
  "reason" text,
  "status" varchar(16) NOT NULL DEFAULT 'pending',
  "approved_by" varchar(256),
  "approved_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "attendance_records" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "employee_id" integer REFERENCES "employees"("id") ON DELETE CASCADE,
  "date" date NOT NULL,
  "check_in" timestamp,
  "check_out" timestamp,
  "status" varchar(16) NOT NULL DEFAULT 'present',
  "notes" text,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "projects" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(256) NOT NULL,
  "description" text,
  "status" varchar(16) NOT NULL DEFAULT 'active',
  "start_date" date,
  "end_date" date,
  "budget" numeric(14,2),
  "spent" numeric(14,2) NOT NULL DEFAULT 0,
  "progress" integer NOT NULL DEFAULT 0,
  "manager" varchar(128),
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "project_tasks" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "title" varchar(256) NOT NULL,
  "description" text,
  "status" varchar(16) NOT NULL DEFAULT 'todo',
  "priority" varchar(16) NOT NULL DEFAULT 'medium',
  "due_date" date,
  "assigned_to" integer REFERENCES "employees"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "accounting_periods" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "status" varchar(16) NOT NULL DEFAULT 'open',
  "closed_by" varchar(256),
  "closed_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "cost_centers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "code" varchar(32) NOT NULL,
  "name" varchar(128) NOT NULL,
  "parent_id" integer REFERENCES "cost_centers"("id") ON DELETE SET NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Media and voice persistence foundation
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "storage_objects" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "owner_open_id" varchar(256),
  "provider" varchar(32) NOT NULL DEFAULT 'hrb',
  "storage_key" varchar(512) NOT NULL,
  "original_filename" varchar(255),
  "content_type" varchar(128),
  "size_bytes" bigint,
  "checksum_sha256" varchar(64),
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "storage_objects_tenant_key_uq" ON "storage_objects" ("tenant_id","storage_key");

CREATE TABLE IF NOT EXISTS "media_files" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "storage_object_id" integer REFERENCES "storage_objects"("id") ON DELETE RESTRICT,
  "entity_type" varchar(64),
  "entity_id" varchar(128),
  "purpose" varchar(64),
  "uploaded_by" varchar(256),
  "metadata" jsonb,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "media_files_entity_idx" ON "media_files" ("tenant_id","entity_type","entity_id");

CREATE TABLE IF NOT EXISTS "voice_transcriptions" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "storage_object_id" integer REFERENCES "storage_objects"("id") ON DELETE RESTRICT,
  "requested_by" varchar(256),
  "source_language" varchar(32),
  "target_language" varchar(32),
  "transcript" text,
  "translation" text,
  "duration_seconds" numeric(12,3),
  "provider" varchar(64),
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "error_code" varchar(64),
  "created_at" timestamp NOT NULL DEFAULT now(),
  "completed_at" timestamp
);
CREATE INDEX IF NOT EXISTS "voice_transcriptions_tenant_created_idx" ON "voice_transcriptions" ("tenant_id","created_at");

-- Compatibility field required by the fleet workflow.
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "assigned_driver_id" integer;

COMMIT;
