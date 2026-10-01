-- Operations orchestrator persistence (tenant-safe, atomic, append-only audit)
-- Reserved as 0062 because 0061 exists in preserved CRM work.

CREATE TABLE IF NOT EXISTS operations_transactions (
    transaction_id UUID PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    current_state VARCHAR(32) NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT operations_transactions_state_check CHECK (
        current_state IN (
            'REGISTERED', 'IN_OPERATIONS_QUEUE', 'PROCESSING',
            'QUALITY_CHECK', 'COMPLETED', 'FAILED', 'ESCALATED'
        )
    ),
    CONSTRAINT operations_transactions_version_check CHECK (version > 0),
    CONSTRAINT operations_transactions_tenant_transaction_uq UNIQUE (tenant_id, transaction_id)
);

CREATE INDEX IF NOT EXISTS operations_transactions_tenant_state_idx
    ON operations_transactions (tenant_id, current_state, updated_at);

CREATE TABLE IF NOT EXISTS operations_idempotency (
    tenant_id VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    transaction_id UUID NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PROCESSING',
    result_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT operations_idempotency_pkey PRIMARY KEY (tenant_id, idempotency_key),
    CONSTRAINT operations_idempotency_transaction_uq UNIQUE (transaction_id),
    CONSTRAINT operations_idempotency_transaction_fk
        FOREIGN KEY (tenant_id, transaction_id)
        REFERENCES operations_transactions(tenant_id, transaction_id) ON DELETE RESTRICT,
    CONSTRAINT operations_idempotency_status_check CHECK (
        status IN ('PROCESSING', 'COMPLETED', 'FAILED')
    )
);

CREATE INDEX IF NOT EXISTS operations_idempotency_tenant_status_idx
    ON operations_idempotency (tenant_id, status, updated_at);

CREATE TABLE IF NOT EXISTS operations_audit_events (
    event_id BIGSERIAL PRIMARY KEY,
    transaction_id UUID NOT NULL,
    tenant_id VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    from_state VARCHAR(32),
    to_state VARCHAR(32),
    stage VARCHAR(64) NOT NULL,
    status_code VARCHAR(64) NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT operations_audit_events_transaction_fk
        FOREIGN KEY (tenant_id, transaction_id)
        REFERENCES operations_transactions(tenant_id, transaction_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS operations_audit_events_tenant_txn_idx
    ON operations_audit_events (tenant_id, transaction_id, created_at);

CREATE OR REPLACE FUNCTION prevent_operations_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'operations_audit_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS operations_audit_events_immutable ON operations_audit_events;
CREATE TRIGGER operations_audit_events_immutable
    BEFORE UPDATE OR DELETE ON operations_audit_events
    FOR EACH ROW EXECUTE FUNCTION prevent_operations_audit_mutation();

CREATE TABLE IF NOT EXISTS operations_outbox (
    outbox_id BIGSERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    transaction_id UUID NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json JSONB NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT operations_outbox_attempts_check CHECK (attempts >= 0),
    CONSTRAINT operations_outbox_transaction_fk
        FOREIGN KEY (tenant_id, transaction_id)
        REFERENCES operations_transactions(tenant_id, transaction_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS operations_outbox_unprocessed_idx
    ON operations_outbox (created_at) WHERE processed = FALSE;

CREATE INDEX IF NOT EXISTS operations_outbox_tenant_txn_idx
    ON operations_outbox (tenant_id, transaction_id, created_at);
