BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
UPDATE users SET tenant_id = 'default' WHERE tenant_id IS NULL OR btrim(tenant_id) = '' OR tenant_id = '1';
ALTER TABLE users ALTER COLUMN tenant_id SET DEFAULT 'default';
ALTER TABLE users ALTER COLUMN tenant_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS users_tenant_id_idx ON users(tenant_id);
COMMIT;
