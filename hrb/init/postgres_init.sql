-- HRB Kernel schema — identity, isolation, distribution
SET client_encoding = 'UTF8';

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- IDENTITY
CREATE TABLE IF NOT EXISTS tenants (
    tenant_id     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug          TEXT UNIQUE NOT NULL,
    display_name  TEXT NOT NULL,
    shard_key     INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'active',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS principals (
    principal_id  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id     UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    username      TEXT NOT NULL,
    pw_hash       TEXT NOT NULL,
    roles         TEXT[] NOT NULL DEFAULT '{}',
    mfa_secret    TEXT,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, username)
);

-- DISTRIBUTION (shard map)
CREATE TABLE IF NOT EXISTS shards (
    shard_key     INTEGER PRIMARY KEY,
    node_id       TEXT NOT NULL,
    weight        INTEGER NOT NULL DEFAULT 1,
    is_primary    BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO shards (shard_key, node_id) VALUES
    (0, 'kernel-local'), (1, 'kernel-local'), (2, 'kernel-local'), (3, 'kernel-local')
ON CONFLICT DO NOTHING;

-- ISOLATION (row-level security across all tenant tables)
CREATE TABLE IF NOT EXISTS tenant_data (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id     UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    room          TEXT NOT NULL,
    payload       JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE tenant_data ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_data;
CREATE POLICY tenant_isolation ON tenant_data
    USING (tenant_id::text = current_setting('hrb.tenant_id', true));

-- AUDIT (the kernel's immutable ledger)
CREATE TABLE IF NOT EXISTS audit_log (
    audit_id      BIGSERIAL PRIMARY KEY,
    tenant_id     UUID,
    principal_id  UUID,
    bridge        TEXT NOT NULL,    -- grpc | nats | arrow | http
    action        TEXT NOT NULL,
    resource      TEXT,
    status        TEXT NOT NULL,    -- accepted | denied | failed
    detail        JSONB,
    prev_hash     TEXT NOT NULL DEFAULT '',
    self_hash     TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_tenant ON audit_log(tenant_id, created_at DESC);

-- Bootstrap tenant
INSERT INTO tenants (slug, display_name, shard_key)
VALUES ('root', 'HRB Root Tenant', 0)
ON CONFLICT (slug) DO NOTHING;
