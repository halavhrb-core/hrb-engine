BEGIN;

CREATE TABLE lease_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  payments_minor bigint[] NOT NULL CHECK (
    cardinality(payments_minor) > 0
    AND array_position(payments_minor, NULL) IS NULL
    AND 0 < ALL (payments_minor)
  ),
  periodic_rate_ppm bigint NOT NULL CHECK (
    periodic_rate_ppm BETWEEN 0 AND 10000000
  ),
  liability_initial_minor bigint NOT NULL CHECK (liability_initial_minor >= 0),
  initial_direct_costs_minor bigint NOT NULL DEFAULT 0 CHECK (
    initial_direct_costs_minor >= 0
  ),
  prepayments_minor bigint NOT NULL DEFAULT 0 CHECK (prepayments_minor >= 0),
  incentives_minor bigint NOT NULL DEFAULT 0 CHECK (incentives_minor >= 0),
  rou_carrying_minor bigint NOT NULL CHECK (rou_carrying_minor >= 0),
  rule_set_version text NOT NULL CHECK (NULLIF(btrim(rule_set_version), '') IS NOT NULL),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved')),
  remeasurement_of_id uuid,
  created_by_actor_id uuid NOT NULL,
  approved_by_actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approved_at timestamptz,
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, created_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, approved_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, remeasurement_of_id)
    REFERENCES lease_measurements(tenant_id, legal_entity_id, id),
  CHECK (remeasurement_of_id IS DISTINCT FROM id),
  CHECK (
    remeasurement_of_id IS NOT NULL
    OR rou_carrying_minor = (
      liability_initial_minor
      + initial_direct_costs_minor
      + prepayments_minor
      - incentives_minor
    )
  ),
  CHECK (
    (status = 'proposed' AND approved_by_actor_id IS NULL AND approved_at IS NULL)
    OR
    (
      status = 'approved'
      AND approved_by_actor_id IS NOT NULL
      AND approved_at IS NOT NULL
      AND approved_by_actor_id <> created_by_actor_id
    )
  )
);

CREATE TABLE lease_amortization_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  measurement_id uuid NOT NULL,
  period_index integer NOT NULL CHECK (period_index > 0),
  opening_liability_minor bigint NOT NULL CHECK (opening_liability_minor >= 0),
  interest_minor bigint NOT NULL CHECK (interest_minor >= 0),
  payment_minor bigint NOT NULL CHECK (payment_minor > 0),
  closing_liability_minor bigint NOT NULL CHECK (closing_liability_minor >= 0),
  UNIQUE (tenant_id, legal_entity_id, measurement_id, period_index),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, measurement_id)
    REFERENCES lease_measurements(tenant_id, legal_entity_id, id)
);

CREATE TABLE advisory_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  proposal_type text NOT NULL CHECK (NULLIF(btrim(proposal_type), '') IS NOT NULL),
  payload jsonb NOT NULL,
  data_classification text NOT NULL CHECK (
    data_classification IN ('S0', 'S1', 'S2', 'S3')
  ),
  model_route text NOT NULL CHECK (model_route IN ('none', 'local', 'cloud')),
  status text NOT NULL DEFAULT 'proposed' CHECK (
    status IN ('proposed', 'reviewed', 'approved', 'rejected', 'applied')
  ),
  proposed_by_kind text NOT NULL CHECK (proposed_by_kind IN ('ai_agent', 'human')),
  proposed_by_actor_id uuid,
  request_actor_id uuid NOT NULL,
  reviewed_by_actor_id uuid,
  reviewed_at timestamptz,
  approved_by_actor_id uuid,
  approved_at timestamptz,
  rejected_by_actor_id uuid,
  rejected_at timestamptz,
  rejection_reason text,
  applied_by_actor_id uuid,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, proposed_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, request_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, reviewed_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, approved_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, rejected_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, applied_by_actor_id)
    REFERENCES users(tenant_id, id),
  CHECK (
    (proposed_by_kind = 'ai_agent' AND proposed_by_actor_id IS NULL)
    OR
    (proposed_by_kind = 'human' AND proposed_by_actor_id IS NOT NULL)
  ),
  CHECK (data_classification IN ('S0', 'S1') OR model_route <> 'cloud'),
  CHECK (
    (
      status = 'proposed'
      AND reviewed_by_actor_id IS NULL
      AND reviewed_at IS NULL
      AND approved_by_actor_id IS NULL
      AND approved_at IS NULL
      AND rejected_by_actor_id IS NULL
      AND rejected_at IS NULL
      AND rejection_reason IS NULL
      AND applied_by_actor_id IS NULL
      AND applied_at IS NULL
    )
    OR (
      status = 'reviewed'
      AND reviewed_by_actor_id IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND reviewed_by_actor_id IS DISTINCT FROM proposed_by_actor_id
      AND approved_by_actor_id IS NULL
      AND approved_at IS NULL
      AND rejected_by_actor_id IS NULL
      AND rejected_at IS NULL
      AND rejection_reason IS NULL
      AND applied_by_actor_id IS NULL
      AND applied_at IS NULL
    )
    OR (
      status = 'approved'
      AND reviewed_by_actor_id IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND approved_by_actor_id IS NOT NULL
      AND approved_at IS NOT NULL
      AND approved_by_actor_id IS DISTINCT FROM proposed_by_actor_id
      AND approved_by_actor_id <> reviewed_by_actor_id
      AND approved_at >= reviewed_at
      AND rejected_by_actor_id IS NULL
      AND rejected_at IS NULL
      AND rejection_reason IS NULL
      AND applied_by_actor_id IS NULL
      AND applied_at IS NULL
    )
    OR (
      status = 'rejected'
      AND rejected_by_actor_id IS NOT NULL
      AND rejected_at IS NOT NULL
      AND NULLIF(btrim(rejection_reason), '') IS NOT NULL
      AND rejected_by_actor_id IS DISTINCT FROM proposed_by_actor_id
      AND (
        (reviewed_by_actor_id IS NULL AND reviewed_at IS NULL)
        OR
        (
          reviewed_by_actor_id IS NOT NULL
          AND reviewed_at IS NOT NULL
          AND rejected_at >= reviewed_at
        )
      )
      AND approved_by_actor_id IS NULL
      AND approved_at IS NULL
      AND applied_by_actor_id IS NULL
      AND applied_at IS NULL
    )
    OR (
      status = 'applied'
      AND reviewed_by_actor_id IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND approved_by_actor_id IS NOT NULL
      AND approved_at IS NOT NULL
      AND applied_by_actor_id IS NOT NULL
      AND applied_at IS NOT NULL
      AND approved_by_actor_id <> reviewed_by_actor_id
      AND applied_by_actor_id IS DISTINCT FROM proposed_by_actor_id
      AND applied_by_actor_id <> reviewed_by_actor_id
      AND applied_by_actor_id <> approved_by_actor_id
      AND applied_at >= approved_at
      AND rejected_by_actor_id IS NULL
      AND rejected_at IS NULL
      AND rejection_reason IS NULL
    )
  )
);

CREATE TABLE zatca_submission_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  evidence_id uuid NOT NULL,
  environment text NOT NULL CHECK (environment IN ('simulation', 'production')),
  flow text NOT NULL CHECK (flow IN ('clearance', 'reporting')),
  icv bigint NOT NULL CHECK (icv > 0),
  pih_base64 char(44) NOT NULL CHECK (pih_base64 ~ '^[A-Za-z0-9+/]{43}=$'),
  invoice_hash_base64 char(44) NOT NULL CHECK (
    invoice_hash_base64 ~ '^[A-Za-z0-9+/]{43}=$'
  ),
  qr_tlv bytea,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'prepared')),
  created_by_actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  prepared_at timestamptz,
  UNIQUE (tenant_id, legal_entity_id, icv),
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, evidence_id)
    REFERENCES financial_evidence(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, created_by_actor_id)
    REFERENCES users(tenant_id, id),
  CHECK (
    (status = 'draft' AND prepared_at IS NULL AND qr_tlv IS NULL)
    OR
    (status = 'prepared' AND prepared_at IS NOT NULL AND qr_tlv IS NOT NULL)
  )
);

CREATE FUNCTION app.guard_lease_measurement() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'lease measurements cannot be deleted';
  END IF;

  IF app.current_actor_id() IS NULL THEN
    RAISE EXCEPTION 'lease measurement requires an authenticated database actor';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    IF NEW.status <> 'proposed'
      OR NEW.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
    THEN
      RAISE EXCEPTION 'lease measurement must begin as an authenticated proposal';
    END IF;
    IF NOT (
      app.actor_has_role_scope(
        app.current_actor_id(), 'accountant', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
      OR app.actor_has_role_scope(
        app.current_actor_id(), 'finance_manager', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    ) THEN
      RAISE EXCEPTION 'lease measurement actor lacks accounting scope';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id,
    NEW.currency,
    NEW.payments_minor,
    NEW.periodic_rate_ppm,
    NEW.liability_initial_minor,
    NEW.initial_direct_costs_minor,
    NEW.prepayments_minor,
    NEW.incentives_minor,
    NEW.rou_carrying_minor,
    NEW.rule_set_version,
    NEW.remeasurement_of_id,
    NEW.created_by_actor_id,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.branch_id,
    OLD.currency,
    OLD.payments_minor,
    OLD.periodic_rate_ppm,
    OLD.liability_initial_minor,
    OLD.initial_direct_costs_minor,
    OLD.prepayments_minor,
    OLD.incentives_minor,
    OLD.rou_carrying_minor,
    OLD.rule_set_version,
    OLD.remeasurement_of_id,
    OLD.created_by_actor_id,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'lease measurement content and scope are immutable';
  END IF;

  IF OLD.status <> 'proposed'
    OR NEW.status <> 'approved'
    OR NEW.approved_by_actor_id IS DISTINCT FROM app.current_actor_id()
    OR NEW.approved_by_actor_id = NEW.created_by_actor_id
    OR NOT app.actor_has_role_scope(
      app.current_actor_id(), 'approver', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
    )
  THEN
    RAISE EXCEPTION 'lease measurement requires independent scoped approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.lease_amortization_lines line
    WHERE line.tenant_id = NEW.tenant_id
      AND line.legal_entity_id = NEW.legal_entity_id
      AND line.measurement_id = NEW.id
  ) <> cardinality(NEW.payments_minor)
  OR EXISTS (
    SELECT 1
    FROM (
      SELECT
        line.*,
        lag(line.closing_liability_minor) OVER (
          ORDER BY line.period_index
        ) AS prior_closing_minor
      FROM public.lease_amortization_lines line
      WHERE line.tenant_id = NEW.tenant_id
        AND line.legal_entity_id = NEW.legal_entity_id
        AND line.measurement_id = NEW.id
    ) schedule
    WHERE schedule.period_index > cardinality(NEW.payments_minor)
      OR schedule.payment_minor IS DISTINCT FROM NEW.payments_minor[schedule.period_index]
      OR schedule.opening_liability_minor IS DISTINCT FROM (
        CASE
          WHEN schedule.period_index = 1 THEN NEW.liability_initial_minor
          ELSE schedule.prior_closing_minor
        END
      )
      OR schedule.closing_liability_minor IS DISTINCT FROM (
        schedule.opening_liability_minor
        + schedule.interest_minor
        - schedule.payment_minor
      )
      OR (
        schedule.period_index < cardinality(NEW.payments_minor)
        AND schedule.interest_minor IS DISTINCT FROM (
          (
            schedule.opening_liability_minor * NEW.periodic_rate_ppm
            + 500000
          ) / 1000000
        )
      )
      OR (
        schedule.period_index = cardinality(NEW.payments_minor)
        AND schedule.closing_liability_minor <> 0
      )
  ) THEN
    RAISE EXCEPTION 'lease amortization schedule does not reconcile';
  END IF;

  NEW.approved_at := clock_timestamp();
  RETURN NEW;
END $$;

CREATE FUNCTION app.guard_lease_amortization_line() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
DECLARE measurement_branch uuid;
DECLARE measurement_status text;
DECLARE measurement_creator uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'lease amortization lines are append-only';
  END IF;

  SELECT branch_id, status, created_by_actor_id
    INTO measurement_branch, measurement_status, measurement_creator
  FROM public.lease_measurements
  WHERE tenant_id = NEW.tenant_id
    AND legal_entity_id = NEW.legal_entity_id
    AND id = NEW.measurement_id;

  IF NOT FOUND OR measurement_branch IS DISTINCT FROM NEW.branch_id THEN
    RAISE EXCEPTION 'lease amortization scope must match its measurement';
  END IF;
  IF measurement_status <> 'proposed'
    OR measurement_creator IS DISTINCT FROM app.current_actor_id()
  THEN
    RAISE EXCEPTION 'lease amortization lines require the authenticated proposal owner';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION app.guard_advisory_proposal() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'advisory proposals cannot be deleted';
  END IF;
  IF app.current_actor_id() IS NULL THEN
    RAISE EXCEPTION 'advisory proposal requires an authenticated database actor';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    IF NEW.status <> 'proposed'
      OR NEW.request_actor_id IS DISTINCT FROM app.current_actor_id()
      OR (
        NEW.proposed_by_kind = 'human'
        AND NEW.proposed_by_actor_id IS DISTINCT FROM app.current_actor_id()
      )
    THEN
      RAISE EXCEPTION 'advisory proposal must begin with an authenticated request';
    END IF;
    IF NOT (
      app.actor_has_role_scope(
        app.current_actor_id(), 'accountant', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
      OR app.actor_has_role_scope(
        app.current_actor_id(), 'finance_manager', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    ) THEN
      RAISE EXCEPTION 'advisory proposer lacks accounting scope';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id,
    NEW.proposal_type,
    NEW.payload,
    NEW.data_classification,
    NEW.model_route,
    NEW.proposed_by_kind,
    NEW.proposed_by_actor_id,
    NEW.request_actor_id,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.branch_id,
    OLD.proposal_type,
    OLD.payload,
    OLD.data_classification,
    OLD.model_route,
    OLD.proposed_by_kind,
    OLD.proposed_by_actor_id,
    OLD.request_actor_id,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'advisory proposal content and scope are immutable';
  END IF;

  IF OLD.status = 'proposed' AND NEW.status = 'reviewed' THEN
    IF NEW.reviewed_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NEW.reviewed_by_actor_id = NEW.proposed_by_actor_id
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'approver', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'advisory review requires an independent scoped approver';
    END IF;
    NEW.reviewed_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.status IN ('proposed', 'reviewed') AND NEW.status = 'rejected' THEN
    IF NEW.reviewed_by_actor_id IS DISTINCT FROM OLD.reviewed_by_actor_id
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
      OR NEW.rejected_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NEW.rejected_by_actor_id = NEW.proposed_by_actor_id
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'approver', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'advisory rejection requires an independent scoped approver';
    END IF;
    NEW.rejected_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.status = 'reviewed' AND NEW.status = 'approved' THEN
    IF NEW.reviewed_by_actor_id IS DISTINCT FROM OLD.reviewed_by_actor_id
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
      OR NEW.approved_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NEW.approved_by_actor_id = NEW.proposed_by_actor_id
      OR NEW.approved_by_actor_id = NEW.reviewed_by_actor_id
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'approver', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'advisory approval requires an independent scoped approver';
    END IF;
    NEW.approved_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'applied' THEN
    IF NEW.reviewed_by_actor_id IS DISTINCT FROM OLD.reviewed_by_actor_id
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
      OR NEW.approved_by_actor_id IS DISTINCT FROM OLD.approved_by_actor_id
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
      OR NEW.applied_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NEW.applied_by_actor_id IS NOT DISTINCT FROM NEW.proposed_by_actor_id
      OR NEW.applied_by_actor_id = NEW.reviewed_by_actor_id
      OR NEW.applied_by_actor_id = NEW.approved_by_actor_id
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'finance_manager',
        NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'advisory application requires a scoped finance manager';
    END IF;
    NEW.applied_at := clock_timestamp();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid advisory proposal lifecycle transition';
END $$;

CREATE FUNCTION app.guard_zatca_submission_intent() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ZATCA submission intents cannot be deleted';
  END IF;
  IF NEW.environment = 'production' THEN
    RAISE EXCEPTION 'production ZATCA activation requires a separate owner-approved migration';
  END IF;
  IF app.current_actor_id() IS NULL THEN
    RAISE EXCEPTION 'ZATCA preparation requires an authenticated database actor';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    IF NEW.status <> 'draft'
      OR NEW.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
    THEN
      RAISE EXCEPTION 'ZATCA intent must begin as an authenticated draft';
    END IF;
    IF NOT (
      app.actor_has_role_scope(
        app.current_actor_id(), 'accountant', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
      OR app.actor_has_role_scope(
        app.current_actor_id(), 'finance_manager', NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    ) THEN
      RAISE EXCEPTION 'ZATCA preparation actor lacks accounting scope';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id,
    NEW.evidence_id,
    NEW.environment,
    NEW.flow,
    NEW.icv,
    NEW.pih_base64,
    NEW.invoice_hash_base64,
    NEW.created_by_actor_id,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.branch_id,
    OLD.evidence_id,
    OLD.environment,
    OLD.flow,
    OLD.icv,
    OLD.pih_base64,
    OLD.invoice_hash_base64,
    OLD.created_by_actor_id,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'ZATCA intent content and scope are immutable';
  END IF;
  IF OLD.status <> 'draft'
    OR NEW.status <> 'prepared'
    OR OLD.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
  THEN
    RAISE EXCEPTION 'only the authenticated draft owner may prepare a ZATCA intent';
  END IF;
  NEW.prepared_at := clock_timestamp();
  RETURN NEW;
END $$;

CREATE TRIGGER guard_lease_measurement
BEFORE INSERT OR UPDATE OR DELETE ON lease_measurements
FOR EACH ROW EXECUTE FUNCTION app.guard_lease_measurement();

CREATE TRIGGER guard_lease_amortization_line
BEFORE INSERT OR UPDATE OR DELETE ON lease_amortization_lines
FOR EACH ROW EXECUTE FUNCTION app.guard_lease_amortization_line();

CREATE TRIGGER guard_advisory_proposal
BEFORE INSERT OR UPDATE OR DELETE ON advisory_proposals
FOR EACH ROW EXECUTE FUNCTION app.guard_advisory_proposal();

CREATE TRIGGER guard_zatca_submission_intent
BEFORE INSERT OR UPDATE OR DELETE ON zatca_submission_intents
FOR EACH ROW EXECUTE FUNCTION app.guard_zatca_submission_intent();

ALTER TABLE lease_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_measurements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_lease_measurements ON lease_measurements
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

ALTER TABLE lease_amortization_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_amortization_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_lease_amortization_lines ON lease_amortization_lines
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

ALTER TABLE advisory_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE advisory_proposals FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_advisory_proposals ON advisory_proposals
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

ALTER TABLE zatca_submission_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE zatca_submission_intents FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_zatca_submission_intents ON zatca_submission_intents
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

COMMIT;
