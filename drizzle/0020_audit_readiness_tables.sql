-- 0020: the three tables auditReadiness needs.
--
-- docs/reserve/.../auditReadiness.ts computes five audit gates against real data:
--   1. audit chain continuity AND creator != approver on every journal entry
--   2. bank reconciliation with no unmatched items
--   3. document SHA-256 coverage at 100%
--   4. no pending events older than 30 days
--   5. an export bundle that unlocks only when gates 1-4 all pass
--
-- journal_entries and journal_lines are already deployed, and the `auditLogs` import in
-- that router refers to the deployed audit_trail. Only these three were missing.
--
-- Gate 5's dependency on the other four is the reason this router is worth restoring
-- rather than rewriting: an audit package that can be exported while reconciliation is
-- incomplete is worse than no package, because it carries the appearance of completeness.

-- Bank reconciliation items. Gate 2 fails while any row is 'unmatched'.
CREATE TABLE IF NOT EXISTS reconciliation_items (
  id                bigserial PRIMARY KEY,
  tenant_id         varchar(64) NOT NULL DEFAULT 'default',
  bank_account_ref  varchar(128) NOT NULL,
  statement_date    date,
  amount            numeric(14, 2) NOT NULL,
  currency          char(3) NOT NULL DEFAULT 'SAR',
  description       text,
  journal_entry_id  bigint,
  -- 'explained' is deliberately distinct from 'resolved'. A difference that someone has
  -- accounted for in writing is not the same as a difference that no longer exists, and
  -- collapsing the two would let a permanent discrepancy be closed by explaining it.
  status            varchar(24) NOT NULL DEFAULT 'unmatched',
  explanation       text,
  resolved_by       integer,
  resolved_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reconciliation_items_status_check
    CHECK (status IN ('unmatched', 'explained', 'resolved', 'written_off')),
  -- An explained or written-off item without a written reason is an unexplained item
  -- wearing a different label.
  CONSTRAINT reconciliation_items_explanation_required CHECK (
    status NOT IN ('explained', 'written_off') OR explanation IS NOT NULL
  ),
  -- A resolved item must record who resolved it and when. Gate 2 passing on rows that
  -- nobody is accountable for would make the gate meaningless.
  CONSTRAINT reconciliation_items_resolution_attributed CHECK (
    status <> 'resolved' OR (resolved_by IS NOT NULL AND resolved_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS reconciliation_items_tenant_status_idx
  ON reconciliation_items (tenant_id, status);

-- Documents backing accounting records. Gate 3 requires every row to carry a content
-- hash, so that a stored document can be proven not to have been substituted.
CREATE TABLE IF NOT EXISTS documents (
  id             bigserial PRIMARY KEY,
  tenant_id      varchar(64) NOT NULL DEFAULT 'default',
  doc_type       varchar(48) NOT NULL,
  title          varchar(255),
  storage_key    varchar(512),
  -- SHA-256 of the file content. Gate 3 counts a document as covered when this is
  -- present: without it a stored object can be replaced and no record would show it.
  sha256_hash    char(64),
  file_hash      varchar(128),
  mime_type      varchar(128),
  size_bytes     bigint,
  entity_type    varchar(48),
  entity_id      bigint,
  uploaded_by    integer,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documents_size_nonnegative CHECK (size_bytes IS NULL OR size_bytes >= 0),
  -- A row that names no stored object and carries no hash documents nothing.
  CONSTRAINT documents_has_content_reference CHECK (
    storage_key IS NOT NULL OR sha256_hash IS NOT NULL OR file_hash IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS documents_tenant_idx ON documents (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS documents_entity_idx ON documents (tenant_id, entity_type, entity_id);

-- Events captured but not yet turned into accounting records — a voice note, a message,
-- a transfer notification. Gate 4 fails while any remain pending, and flags those older
-- than thirty days.
--
-- This table is why gate 4 exists: an obligation that was recorded informally and never
-- posted is invisible in the ledger while still being owed.
CREATE TABLE IF NOT EXISTS pending_events (
  id            bigserial PRIMARY KEY,
  tenant_id     varchar(64) NOT NULL DEFAULT 'default',
  event_type    varchar(32) NOT NULL,
  source_ref    varchar(255),
  summary       text,
  amount        numeric(14, 2),
  currency      char(3) DEFAULT 'SAR',
  status        varchar(24) NOT NULL DEFAULT 'pending',
  resolved_ref  varchar(255),
  created_by    integer,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  CONSTRAINT pending_events_type_check
    CHECK (event_type IN ('voice', 'message', 'transfer', 'document', 'manual')),
  CONSTRAINT pending_events_status_check
    CHECK (status IN ('pending', 'needs_document', 'posted', 'dismissed')),
  -- A posted event must point at what it became, otherwise the trail from the informal
  -- record to the ledger entry is broken and gate 4 clears without evidence.
  CONSTRAINT pending_events_posted_has_ref CHECK (
    status <> 'posted' OR resolved_ref IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS pending_events_tenant_status_idx
  ON pending_events (tenant_id, status, created_at);
