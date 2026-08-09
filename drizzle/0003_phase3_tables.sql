-- Migration: 0003_phase3_tables.sql
-- Phase 3 tables — idempotent (IF NOT EXISTS on all objects)
-- Safe to run multiple times. No DROP. No data loss.
-- Target: PostgreSQL (HRB705)

BEGIN;

-- 1. tenants
CREATE TABLE IF NOT EXISTS "tenants" (
  "id" varchar(64) PRIMARY KEY DEFAULT 'default',
  "name" varchar(256) NOT NULL DEFAULT 'Default Tenant',
  "plan" varchar(32) NOT NULL DEFAULT 'starter',
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- 2. ai_providers
CREATE TABLE IF NOT EXISTS "ai_providers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "provider_type" varchar(32) NOT NULL,
  "base_url" varchar(512),
  "model_id" varchar(128),
  "api_key_hint" varchar(8),
  "api_key_encrypted" text,
  "connection_status" varchar(32) NOT NULL DEFAULT 'not_configured',
  "last_tested_at" timestamp,
  "is_active" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- 3. ai_usage_log
CREATE TABLE IF NOT EXISTS "ai_usage_log" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "provider_id" integer REFERENCES "ai_providers"("id") ON DELETE SET NULL,
  "model_id" varchar(128),
  "prompt_tokens" integer NOT NULL DEFAULT 0,
  "completion_tokens" integer NOT NULL DEFAULT 0,
  "latency_ms" integer,
  "status" varchar(16) NOT NULL DEFAULT 'success',
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- 4. accounting_periods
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

-- 5. cost_centers
CREATE TABLE IF NOT EXISTS "cost_centers" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "code" varchar(32) NOT NULL,
  "name" varchar(128) NOT NULL,
  "parent_id" integer REFERENCES "cost_centers"("id") ON DELETE SET NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- 6. audit_trail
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

-- 7. warehouses
CREATE TABLE IF NOT EXISTS "warehouses" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "location" varchar(256),
  "manager" varchar(128),
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- 8. inventory_items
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

-- 9. inventory_movements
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

-- 10. leave_requests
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

-- 11. attendance_records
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

-- 12. projects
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

-- 13. project_tasks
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

-- 14. api_keys
CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "key_hash" varchar(64) NOT NULL,
  "key_hint" varchar(8) NOT NULL,
  "scopes" text NOT NULL DEFAULT 'read',
  "is_active" boolean NOT NULL DEFAULT true,
  "last_used_at" timestamp,
  "expires_at" timestamp,
  "created_by" varchar(256),
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- 15. integration_registry
CREATE TABLE IF NOT EXISTS "integration_registry" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
  "name" varchar(128) NOT NULL,
  "integration_type" varchar(64) NOT NULL,
  "status" varchar(32) NOT NULL DEFAULT 'not_configured',
  "config" jsonb,
  "last_checked_at" timestamp,
  "last_check_result" varchar(16),
  "is_enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS "idx_ai_providers_tenant" ON "ai_providers"("tenant_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_items_tenant" ON "inventory_items"("tenant_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_movements_item" ON "inventory_movements"("item_id");
CREATE INDEX IF NOT EXISTS "idx_leave_requests_employee" ON "leave_requests"("employee_id");
CREATE INDEX IF NOT EXISTS "idx_attendance_employee_date" ON "attendance_records"("employee_id", "date");
CREATE INDEX IF NOT EXISTS "idx_project_tasks_project" ON "project_tasks"("project_id");
CREATE INDEX IF NOT EXISTS "idx_audit_trail_tenant" ON "audit_trail"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_api_keys_tenant" ON "api_keys"("tenant_id");
CREATE INDEX IF NOT EXISTS "idx_integration_registry_tenant" ON "integration_registry"("tenant_id");

-- Add missing column to vehicles if not exists
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='vehicles' AND column_name='assigned_driver_id'
  ) THEN
    ALTER TABLE "vehicles" ADD COLUMN "assigned_driver_id" integer REFERENCES "drivers"("id") ON DELETE SET NULL;
  END IF;
END $$;

COMMIT;
