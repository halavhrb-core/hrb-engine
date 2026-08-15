-- Adds the twelve ai_providers columns the router already reads and writes.
--
-- server/routers/aiProviders.ts governs AI spend for a tenant: a monthly budget in
-- SAR, cost per 1k tokens, a token ceiling, a sampling temperature, a default
-- provider, and the outcome of the last real connection test. Every one of those
-- fields is bound in its SELECT, INSERT and UPDATE statements. None of them exists
-- in the table, so `list` failed with 42703 undefined_column and the AI Providers
-- screen could not render a row — the same class of defect as the Source Manager,
-- surfaced by an executing test rather than a reading.
--
-- The columns are added rather than the router trimmed. Trimming would delete
-- working budget-governance code and the UI bound to it; the migration is what was
-- missing, not the feature. Types follow what the code binds: numeric for money so
-- SAR amounts do not drift on float arithmetic, integer for token counts, and
-- nullable text for the test-result fields the router COALESCEs.
--
-- Idempotent: IF NOT EXISTS throughout, so replaying it on a database that already
-- received part of it is safe.

ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS display_name varchar(200);
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS model_name varchar(128);
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS api_endpoint varchar(512);
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS is_default boolean DEFAULT false NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS last_test_status varchar(32);
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS last_test_message text;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS total_requests integer DEFAULT 0 NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS max_tokens integer DEFAULT 4096 NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS temperature numeric(3, 2) DEFAULT 0.70 NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS cost_per_1k_tokens numeric(10, 4) DEFAULT 0 NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS monthly_budget_sar numeric(12, 2) DEFAULT 0 NOT NULL;
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS monthly_spent_sar numeric(12, 2) DEFAULT 0 NOT NULL;

-- Existing rows carry no display name; the router COALESCEs to `name`, and this
-- makes the stored value agree with what it shows.
UPDATE ai_providers SET display_name = name WHERE display_name IS NULL;

-- `is_default` is meaningful only per tenant: two tenants may each have their own
-- default, but one tenant may not have two. The router enforces this by clearing
-- the flag before setting it; the index makes the database enforce it as well, so a
-- concurrent write cannot leave a tenant with two defaults.
CREATE UNIQUE INDEX IF NOT EXISTS ai_providers_one_default_per_tenant
  ON ai_providers (tenant_id) WHERE is_default;

-- api_keys is queried by tenant on every list; without this the scan grows with the
-- whole table rather than the tenant's share.
CREATE INDEX IF NOT EXISTS api_keys_tenant_idx ON api_keys (tenant_id);
