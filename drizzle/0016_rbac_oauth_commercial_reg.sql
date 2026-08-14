-- ════════════════════════════════════════════════════════════════════════════
-- role_permissions, users OAuth identity, tenants commercial registration
--
-- Three things the wired code reads that the deployed schema does not carry.
-- ════════════════════════════════════════════════════════════════════════════

-- ── role_permissions ────────────────────────────────────────────────────────
-- server/auth/rbac.ts reads this table to resolve a role's permitted modules.
-- Its author anticipated the table's absence and documented it:
--
--     // The admin role is the platform-owner boundary used by adminProcedure as
--     // well. Keeping it deterministic avoids a split-brain state where the UI
--     // recognizes the owner but an absent role_permissions seed blocks every
--     // platform-management route.
--     if (role === "admin") return [...RBAC_MODULES];
--
-- So the owner's own access never depended on this table. What did depend on it
-- was every delegated role — an accountant, a fleet supervisor — which could be
-- granted nothing at all, because the query they resolve through had no table to
-- read.
--
-- Permissions are stored per tenant. One organisation's definition of what an
-- accountant may see is not another's, and a shared definition would leak the
-- structure of one client's business into another's.
CREATE TABLE IF NOT EXISTS "role_permissions" (
  "id"          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  "tenant_id"   varchar(64)  DEFAULT 'default' NOT NULL,
  "role_name"   varchar(64)  NOT NULL,

  -- Module identifiers. rbac.ts filters this against RBAC_MODULE_SET on read, so
  -- an unrecognised entry cannot grant anything even if it reaches the row —
  -- privilege cannot be escalated by writing junk here.
  "permissions" jsonb        DEFAULT '[]'::jsonb NOT NULL,

  "description" varchar(500),
  "created_at"  timestamp    DEFAULT now() NOT NULL,
  "updated_at"  timestamp    DEFAULT now() NOT NULL,

  CONSTRAINT "role_permissions_permissions_is_array"
    CHECK (jsonb_typeof("permissions") = 'array')
);

-- One definition per role per tenant; rbac.ts queries on exactly this pair.
CREATE UNIQUE INDEX IF NOT EXISTS "role_permissions_tenant_role_key"
  ON "role_permissions" ("tenant_id", "role_name");

-- ── users OAuth identity ────────────────────────────────────────────────────
-- server/auth/router.ts resolves a returning federated user by provider and
-- provider-side identifier:
--
--     .where(and(eq(users.oauthProvider, provider),
--                eq(users.oauthProviderId, userInfo.providerId)))
--
-- Neither column existed, so a Microsoft sign-in had nothing to match on. This is
-- one of the two independent reasons Microsoft login did not complete; the other
-- was a rejected client secret. Fixing either alone leaves the flow broken, which
-- is why it appeared to be fixed more than once without working.
--
-- The provider-side identifier is matched rather than the email address because an
-- address can be reassigned within a directory while the subject identifier is
-- stable.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "oauth_provider"    varchar(32);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "oauth_provider_id" varchar(255);

-- Serves the lookup above, and prevents one directory identity being attached to
-- two accounts.
CREATE UNIQUE INDEX IF NOT EXISTS "users_oauth_identity_key"
  ON "users" ("oauth_provider", "oauth_provider_id")
  WHERE "oauth_provider" IS NOT NULL AND "oauth_provider_id" IS NOT NULL;

-- ── tenants commercial registration ─────────────────────────────────────────
-- Read by server/auth/router.ts during tenant registration.
--
-- For a licensed goods carrier this is not an optional profile field: the
-- commercial registration number is how the carrier is identified to the
-- Transport General Authority and to an insurer assessing a claim. A policy
-- issued against an unidentified carrier is not a policy that pays.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "commercial_reg_no" varchar(32);

CREATE UNIQUE INDEX IF NOT EXISTS "tenants_commercial_reg_no_key"
  ON "tenants" ("commercial_reg_no")
  WHERE "commercial_reg_no" IS NOT NULL;
