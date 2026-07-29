BEGIN;
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), legal_name text NOT NULL,
  base_currency char(3) NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE accounting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  starts_on date NOT NULL, ends_on date NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'closed')),
  UNIQUE (tenant_id, starts_on, ends_on), UNIQUE (tenant_id, id), CHECK (starts_on <= ends_on)
);
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  code text NOT NULL, name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('asset','liability','equity','revenue','expense')),
  active boolean NOT NULL DEFAULT true, UNIQUE (tenant_id, code), UNIQUE (tenant_id, id)
);
CREATE TABLE journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  period_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','submitted','approved','posted','reversed')),
  occurred_on date NOT NULL, description text NOT NULL, initiator_id uuid NOT NULL,
  posted_at timestamptz, reversal_of_id uuid REFERENCES journal_entries(id), UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, period_id) REFERENCES accounting_periods(tenant_id, id),
  CHECK ((status IN ('posted','reversed')) = (posted_at IS NOT NULL))
);
CREATE TABLE journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  entry_id uuid NOT NULL, account_id uuid NOT NULL, currency char(3) NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  FOREIGN KEY (tenant_id, entry_id) REFERENCES journal_entries(tenant_id, id),
  FOREIGN KEY (tenant_id, account_id) REFERENCES accounts(tenant_id, id),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
COMMIT;
