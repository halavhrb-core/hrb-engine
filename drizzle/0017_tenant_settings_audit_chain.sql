-- 0017: tenant settings + tamper-evident audit chain
--
-- Two columns that revive three capabilities already written and unreachable.
--
-- 1. tenants.settings (jsonb)
--
-- server/routers/modules.ts stores each tenant's enabled module set in
-- tenants.settings and reads it back through resolveEnabledModules(). The column
-- was never deployed, so setEnabledModules would have failed at the database,
-- not at compile time. Without it there is no platform-owner surface at all:
-- listTenants, tenantConfig and setEnabledModules are the owner's control room,
-- and canAccessRoute — which RouteGuard consults before rendering any page — reads
-- the same value. An absent column disabled route guarding across the whole UI.
--
-- The router also expects tenants.code and tenants.status. Neither is added here:
--   * code    → tenants.id is itself the textual key ('burq-ghaith'), so a second
--               identifier column would be redundant and could drift from it.
--   * status  → is_active (boolean) is already deployed and carries the meaning.
-- The router is adapted to the deployed shape instead. Adding columns to match
-- code written against an undeployed schema would import that schema's mistakes.
--
-- 2. audit_trail.hash_chain
--
-- server/routers/auditLogs.ts chains every audit record to its predecessor:
--
--     const last = await db.select({ hashChain: auditLogs.hashChain })
--       .from(auditLogs).where(eq(auditLogs.tenantId, tenantId))
--       .orderBy(desc(auditLogs.id))
--
-- Each row's hash covers the previous row's hash, so no past event can be altered
-- or removed without breaking the chain, and a break is detectable arithmetically.
-- That is the difference between a log and evidence: a mutable log proves nothing
-- about what it no longer contains.
--
-- This matters twice over for this platform. Under the Personal Data Protection
-- Law the controller must be able to demonstrate who accessed personal data and
-- when; a log that can be edited cannot demonstrate anything. And on a carrier
-- liability claim, the custody trail is what the insurer examines — a tamper-
-- evident chain is what makes it admissible rather than assertable.
--
-- The chain is added to the deployed audit_trail rather than by creating a second
-- audit_logs table. Two parallel audit tables would split the evidence, and split
-- evidence is worse than none: neither table would be complete, and no reader
-- could tell which one to trust.

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE audit_trail
  ADD COLUMN IF NOT EXISTS hash_chain varchar(128);

-- Reading the chain head is the hot path: every append reads the previous hash
-- for the same tenant, ordered by id. Without this index that is a sequential
-- scan whose cost grows with the trail, which would make auditing progressively
-- more expensive and create pressure to stop auditing.
CREATE INDEX IF NOT EXISTS audit_trail_tenant_chain_idx
  ON audit_trail (tenant_id, id DESC);

-- Burq Ghaith runs on the full_platform plan. Seeding its enabled module set
-- explicitly, rather than leaving it to a default, keeps the platform-owner view
-- truthful from the first request: what the owner sees enabled is what the
-- authorisation layer will actually permit.
UPDATE tenants
   SET settings = jsonb_build_object(
         'enabledModules', jsonb_build_array(
           'logistics', 'inventory', 'accounting', 'hr', 'crm',
           'procurement', 'reports', 'analytics', 'monitoring',
           'integration', 'alerts', 'retail', 'spare_parts', 'projects'
         )
       )
 WHERE id = 'burq-ghaith'
   AND (settings IS NULL OR settings = '{}'::jsonb);
