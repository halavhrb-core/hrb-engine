-- 0041: Database-enforced tenant and actor integrity for onboarding.
-- These tables were introduced by 0039/0040 with tenant_id columns and
-- application-scoped queries. This migration makes the same boundary
-- authoritative in PostgreSQL and prevents cross-tenant evidence references.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_id_id_uq
  ON users (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS source_mirror_connections_tenant_connection_uq
  ON source_mirror_connections (tenant_id, connection_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_activation_journeys_tenant_fk') THEN
    ALTER TABLE business_activation_journeys ADD CONSTRAINT business_activation_journeys_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_prefill_requests_tenant_fk') THEN
    ALTER TABLE business_prefill_requests ADD CONSTRAINT business_prefill_requests_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_role_templates_tenant_fk') THEN
    ALTER TABLE business_role_templates ADD CONSTRAINT business_role_templates_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_passports_tenant_fk') THEN
    ALTER TABLE business_passports ADD CONSTRAINT business_passports_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_mirror_connections_tenant_fk') THEN
    ALTER TABLE source_mirror_connections ADD CONSTRAINT source_mirror_connections_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_credentials_tenant_fk') THEN
    ALTER TABLE compliance_credentials ADD CONSTRAINT compliance_credentials_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_onboarding_audit_log_tenant_fk') THEN
    ALTER TABLE business_onboarding_audit_log ADD CONSTRAINT business_onboarding_audit_log_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_sector_template_configs_tenant_fk') THEN
    ALTER TABLE tenant_sector_template_configs ADD CONSTRAINT tenant_sector_template_configs_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_setup_progress_tenant_fk') THEN
    ALTER TABLE tenant_setup_progress ADD CONSTRAINT tenant_setup_progress_tenant_fk
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_activation_journeys_created_by_fk') THEN
    ALTER TABLE business_activation_journeys ADD CONSTRAINT business_activation_journeys_created_by_fk
      FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_activation_journeys_updated_by_fk') THEN
    ALTER TABLE business_activation_journeys ADD CONSTRAINT business_activation_journeys_updated_by_fk
      FOREIGN KEY (tenant_id, updated_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_prefill_requests_requested_by_fk') THEN
    ALTER TABLE business_prefill_requests ADD CONSTRAINT business_prefill_requests_requested_by_fk
      FOREIGN KEY (tenant_id, requested_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_prefill_requests_confirmed_by_fk') THEN
    ALTER TABLE business_prefill_requests ADD CONSTRAINT business_prefill_requests_confirmed_by_fk
      FOREIGN KEY (tenant_id, confirmed_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_role_templates_created_by_fk') THEN
    ALTER TABLE business_role_templates ADD CONSTRAINT business_role_templates_created_by_fk
      FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_role_templates_updated_by_fk') THEN
    ALTER TABLE business_role_templates ADD CONSTRAINT business_role_templates_updated_by_fk
      FOREIGN KEY (tenant_id, updated_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_role_templates_disabled_by_fk') THEN
    ALTER TABLE business_role_templates ADD CONSTRAINT business_role_templates_disabled_by_fk
      FOREIGN KEY (tenant_id, disabled_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_passports_issued_by_fk') THEN
    ALTER TABLE business_passports ADD CONSTRAINT business_passports_issued_by_fk
      FOREIGN KEY (tenant_id, issued_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_passports_revoked_by_fk') THEN
    ALTER TABLE business_passports ADD CONSTRAINT business_passports_revoked_by_fk
      FOREIGN KEY (tenant_id, revoked_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_mirror_connections_created_by_fk') THEN
    ALTER TABLE source_mirror_connections ADD CONSTRAINT source_mirror_connections_created_by_fk
      FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_mirror_connections_approved_by_fk') THEN
    ALTER TABLE source_mirror_connections ADD CONSTRAINT source_mirror_connections_approved_by_fk
      FOREIGN KEY (tenant_id, approved_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_mirror_connections_disabled_by_fk') THEN
    ALTER TABLE source_mirror_connections ADD CONSTRAINT source_mirror_connections_disabled_by_fk
      FOREIGN KEY (tenant_id, disabled_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_credentials_created_by_fk') THEN
    ALTER TABLE compliance_credentials ADD CONSTRAINT compliance_credentials_created_by_fk
      FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_credentials_verified_by_fk') THEN
    ALTER TABLE compliance_credentials ADD CONSTRAINT compliance_credentials_verified_by_fk
      FOREIGN KEY (tenant_id, verified_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_credentials_archived_by_fk') THEN
    ALTER TABLE compliance_credentials ADD CONSTRAINT compliance_credentials_archived_by_fk
      FOREIGN KEY (tenant_id, archived_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_onboarding_audit_log_actor_fk') THEN
    ALTER TABLE business_onboarding_audit_log ADD CONSTRAINT business_onboarding_audit_log_actor_fk
      FOREIGN KEY (tenant_id, actor_id) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_sector_template_configs_created_by_fk') THEN
    ALTER TABLE tenant_sector_template_configs ADD CONSTRAINT tenant_sector_template_configs_created_by_fk
      FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_sector_template_configs_updated_by_fk') THEN
    ALTER TABLE tenant_sector_template_configs ADD CONSTRAINT tenant_sector_template_configs_updated_by_fk
      FOREIGN KEY (tenant_id, updated_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_sector_template_configs_applied_by_fk') THEN
    ALTER TABLE tenant_sector_template_configs ADD CONSTRAINT tenant_sector_template_configs_applied_by_fk
      FOREIGN KEY (tenant_id, applied_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_sector_template_configs_archived_by_fk') THEN
    ALTER TABLE tenant_sector_template_configs ADD CONSTRAINT tenant_sector_template_configs_archived_by_fk
      FOREIGN KEY (tenant_id, archived_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_setup_progress_updated_by_fk') THEN
    ALTER TABLE tenant_setup_progress ADD CONSTRAINT tenant_setup_progress_updated_by_fk
      FOREIGN KEY (tenant_id, updated_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_setup_progress_source_mirror_fk') THEN
    ALTER TABLE tenant_setup_progress ADD CONSTRAINT tenant_setup_progress_source_mirror_fk
      FOREIGN KEY (tenant_id, source_mirror_connection_id)
      REFERENCES source_mirror_connections(tenant_id, connection_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_setup_progress_intake_batch_fk') THEN
    ALTER TABLE tenant_setup_progress ADD CONSTRAINT tenant_setup_progress_intake_batch_fk
      FOREIGN KEY (tenant_id, intake_batch_id)
      REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT;
  END IF;
END $$;

COMMIT;
